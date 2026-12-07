import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { canUserAccessChannel, canUserAccessMessage } from '@/lib/chatPermissions';
import { getPersonalName } from '@/utils/nameHelper';
import { ChatChannelType, ChatMessage, TeamGroup } from '@/types';
import { dispatchPushNotifications, PushDispatchItem } from '@/lib/pushServer';

export const dynamic = 'force-dynamic';

async function loadMessagesAndTeams(): Promise<{ messages: ChatMessage[]; teams: TeamGroup[] }> {
  const { data } = await supabase
    .from('app_sync_store')
    .select('key, value')
    .in('key', ['messages', 'teams']);

  const messagesRow = data?.find((r) => r.key === 'messages')?.value;
  const teamsRow = data?.find((r) => r.key === 'teams')?.value;

  return {
    messages: Array.isArray(messagesRow) ? messagesRow : [],
    teams: Array.isArray(teamsRow) ? teamsRow : [],
  };
}

async function saveMessages(messages: ChatMessage[]): Promise<void> {
  const { error } = await supabase.from('app_sync_store').upsert({
    key: 'messages',
    value: messages,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error(error.message);
  }
}

// GET /api/chat/messages?channelId=...
export async function GET(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const channelId = searchParams.get('channelId');

    const { messages, teams } = await loadMessagesAndTeams();

    if (channelId) {
      if (!canUserAccessChannel(session.user, channelId, teams)) {
        return NextResponse.json({ error: 'Bạn không có quyền truy cập kênh này.' }, { status: 403 });
      }
      const filtered = messages.filter((m) => m.channelId === channelId);
      return NextResponse.json({ success: true, messages: filtered });
    }

    const authorized = messages.filter((m) => canUserAccessMessage(session.user, m, teams));
    return NextResponse.json({ success: true, messages: authorized });
  } catch (err: any) {
    console.error('[GET /api/chat/messages error]:', err);
    return NextResponse.json({ error: err?.message || 'Lỗi tải tin nhắn.' }, { status: 500 });
  }
}

// POST /api/chat/messages — Gửi tin nhắn mới (xác thực người gửi từ session)
export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const channelId = typeof body?.channelId === 'string' ? body.channelId.trim() : '';
    const channelType: ChatChannelType =
      body?.channelType === 'DIRECT' || body?.channelType === 'TEAM' ? body.channelType : 'GENERAL';
    const content = typeof body?.content === 'string' ? body.content.trim() : '';
    const imageUrl = typeof body?.imageUrl === 'string' ? body.imageUrl : undefined;
    const recipientId = typeof body?.recipientId === 'string' ? body.recipientId : undefined;
    const taskId = typeof body?.taskId === 'string' ? body.taskId : undefined;
    const taskTitle = typeof body?.taskTitle === 'string' ? body.taskTitle : undefined;
    const mentions = Array.isArray(body?.mentions) ? body.mentions.filter((x: any) => typeof x === 'string') : undefined;
    const replyTo =
      body?.replyTo && typeof body.replyTo.id === 'string'
        ? {
            id: body.replyTo.id,
            senderName: String(body.replyTo.senderName || ''),
            content: String(body.replyTo.content || ''),
            imageUrl: typeof body.replyTo.imageUrl === 'string' ? body.replyTo.imageUrl : undefined,
          }
        : undefined;

    if (!channelId || (!content && !imageUrl)) {
      return NextResponse.json({ error: 'Thiếu nội dung tin nhắn hoặc kênh.' }, { status: 400 });
    }

    const { messages, teams } = await loadMessagesAndTeams();
    if (!canUserAccessChannel(session.user, channelId, teams)) {
      return NextResponse.json({ error: 'Bạn không có quyền gửi tin vào kênh này.' }, { status: 403 });
    }

    const senderDisplayName = getPersonalName(session.user.name, false);
    const newMsg: ChatMessage = {
      id: typeof body?.id === 'string' && body.id.startsWith('msg-')
        ? body.id
        : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: session.user.id,
      senderName: senderDisplayName,
      senderAvatar: session.user.avatar,
      senderLevel: session.user.level,
      channelType,
      channelId,
      recipientId: channelType === 'DIRECT' ? recipientId : undefined,
      content,
      imageUrl,
      taskId,
      taskTitle,
      replyTo,
      mentions: mentions && mentions.length > 0 ? mentions : undefined,
      createdAt: new Date().toISOString(),
      readBy: [session.user.id],
    };

    const updated = [...messages, newMsg];
    await saveMessages(updated);

    // Gửi Push Notification cho tin nhắn 1-1 hoặc người được @mention
    const pushTargets = new Set<string>();
    if (channelType === 'DIRECT' && recipientId && recipientId !== session.user.id) {
      pushTargets.add(recipientId);
    }
    if (mentions && mentions.length > 0) {
      mentions.forEach((uid: string) => {
        if (uid !== session.user.id) pushTargets.add(uid);
      });
    }

    if (pushTargets.size > 0) {
      const previewText = content || (imageUrl ? 'Đã gửi một hình ảnh' : 'Tin nhắn mới');
      const items: PushDispatchItem[] = Array.from(pushTargets).map((uid) => ({
        userId: uid,
        title: `💬 Tin nhắn từ ${senderDisplayName}`,
        message: previewText.slice(0, 120),
      }));
      dispatchPushNotifications(items).catch(() => {});
    }

    return NextResponse.json({ success: true, message: newMsg });
  } catch (err: any) {
    console.error('[POST /api/chat/messages error]:', err);
    return NextResponse.json({ error: err?.message || 'Lỗi gửi tin nhắn.' }, { status: 500 });
  }
}

// PATCH /api/chat/messages — mark_read, react, edit, recall, pin
export async function PATCH(req: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) {
      return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const action = body?.action;
    const channelId = typeof body?.channelId === 'string' ? body.channelId : '';
    const messageId = typeof body?.messageId === 'string' ? body.messageId : '';

    const { messages, teams } = await loadMessagesAndTeams();

    if (action === 'mark_read') {
      if (!channelId || !canUserAccessChannel(session.user, channelId, teams)) {
        return NextResponse.json({ error: 'Không có quyền truy cập kênh.' }, { status: 403 });
      }
      let changed = false;
      const updated = messages.map((m) => {
        if (m.channelId === channelId && !m.readBy?.includes(session.user.id)) {
          changed = true;
          return { ...m, readBy: [...(m.readBy || []), session.user.id] };
        }
        return m;
      });
      if (changed) {
        await saveMessages(updated);
      }
      return NextResponse.json({ success: true, changed });
    }

    const targetIndex = messages.findIndex((m) => m.id === messageId);
    if (targetIndex === -1) {
      return NextResponse.json({ error: 'Không tìm thấy tin nhắn.' }, { status: 404 });
    }

    const targetMsg = messages[targetIndex];
    if (!canUserAccessMessage(session.user, targetMsg, teams)) {
      return NextResponse.json({ error: 'Không có quyền thao tác trên tin nhắn này.' }, { status: 403 });
    }

    let nextMsg: ChatMessage = { ...targetMsg };

    if (action === 'react') {
      const emoji = typeof body?.emoji === 'string' ? body.emoji.trim() : '';
      if (!emoji) {
        return NextResponse.json({ error: 'Thiếu biểu tượng cảm xúc.' }, { status: 400 });
      }
      const reactions = { ...(targetMsg.reactions || {}) };
      const usersForEmoji = new Set(reactions[emoji] || []);
      if (usersForEmoji.has(session.user.id)) {
        usersForEmoji.delete(session.user.id);
      } else {
        usersForEmoji.add(session.user.id);
      }
      if (usersForEmoji.size === 0) {
        delete reactions[emoji];
      } else {
        reactions[emoji] = Array.from(usersForEmoji);
      }
      nextMsg.reactions = reactions;
    } else if (action === 'edit') {
      if (targetMsg.senderId !== session.user.id) {
        return NextResponse.json({ error: 'Chỉ người gửi mới được sửa tin nhắn.' }, { status: 403 });
      }
      if (targetMsg.isRecalled) {
        return NextResponse.json({ error: 'Không thể sửa tin nhắn đã thu hồi.' }, { status: 400 });
      }
      const newContent = typeof body?.content === 'string' ? body.content.trim() : '';
      if (!newContent) {
        return NextResponse.json({ error: 'Nội dung không được để trống.' }, { status: 400 });
      }
      nextMsg.content = newContent;
      nextMsg.editedAt = new Date().toISOString();
    } else if (action === 'recall') {
      if (targetMsg.senderId !== session.user.id && session.user.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Bạn không có quyền thu hồi tin nhắn này.' }, { status: 403 });
      }
      nextMsg.isRecalled = true;
      nextMsg.content = '';
      nextMsg.imageUrl = undefined;
      nextMsg.taskId = undefined;
      nextMsg.taskTitle = undefined;
      nextMsg.isPinned = false;
    } else if (action === 'pin') {
      nextMsg.isPinned = !targetMsg.isPinned;
    } else {
      return NextResponse.json({ error: 'Hành động không hợp lệ.' }, { status: 400 });
    }

    const updated = [...messages];
    updated[targetIndex] = nextMsg;
    await saveMessages(updated);

    return NextResponse.json({ success: true, message: nextMsg });
  } catch (err: any) {
    console.error('[PATCH /api/chat/messages error]:', err);
    return NextResponse.json({ error: err?.message || 'Lỗi cập nhật tin nhắn.' }, { status: 500 });
  }
}
