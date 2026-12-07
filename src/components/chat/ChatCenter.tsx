'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { ChatMessage, ChatChannelType, Task, User } from '@/types';
import { getPersonalName } from '@/utils/nameHelper';
import { compressImage } from '@/lib/imageCompression';
import { canUserAccessChannel, getDirectChannelId, isChatLeadership } from '@/lib/chatPermissions';
import {
  MessageSquare,
  Send,
  Image as ImageIcon,
  Check,
  CheckCheck,
  Search,
  Users,
  Globe,
  User as UserIcon,
  X,
  ChevronLeft,
  Sparkles,
  CheckSquare,
  Clock,
  Info,
  Reply,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  Copy,
  ArrowDown,
  AtSign,
  ExternalLink,
} from 'lucide-react';

interface ChatCenterProps {
  onOpenTask?: (task: Task) => void;
}

interface ConversationItem {
  id: string;
  type: ChatChannelType;
  title: string;
  subtitle: string;
  avatar?: string;
  recipientUser?: User;
  unreadCount: number;
  lastMessage?: ChatMessage;
  isOwnTeam?: boolean;
}

const QUICK_REACTIONS = ['👍', '❤️', '✅', '😂'];

const QUICK_CHIPS = [
  '👍 Đã nhận lệnh',
  '🚀 Đang xử lý gấp',
  '📍 Đã có mặt tại hiện trường',
  '✅ Đã xử lý xong, chờ nghiệm thu',
  '⚠️ Cần hỗ trợ thêm vật tư / nhân lực',
];

function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today.getTime() - msgDay.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Hôm nay';
  if (diffDays === 1) return 'Hôm qua';
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function getLevelInfo(user?: Pick<User, 'role' | 'level'>, fallbackLevel?: User['level']) {
  const level = user?.level || fallbackLevel;
  if (user?.role === 'ADMIN') {
    return { label: 'Quản Trị Viên', badge: 'bg-indigo-950 text-indigo-100 border border-indigo-800' };
  }
  if (level === 'LEVEL_1_MANAGER' || user?.role === 'MANAGER') {
    return { label: 'Cấp 1 • Quản Lý', badge: 'bg-amber-100 text-amber-800' };
  }
  if (level === 'LEVEL_2_SECRETARY' || user?.role === 'SECRETARY') {
    return { label: 'Cấp 2 • Điều Phối', badge: 'bg-blue-100 text-blue-800' };
  }
  if (level === 'LEVEL_3_LEAD') {
    return { label: 'Cấp 3 • Giám Sát', badge: 'bg-purple-100 text-purple-800' };
  }
  return { label: 'Cấp 4 • Nhân Viên', badge: 'bg-emerald-100 text-emerald-800' };
}

export function ChatCenter({ onOpenTask }: ChatCenterProps) {
  const {
    currentUser,
    users,
    teams,
    tasks,
    messages,
    sendMessage,
    markChannelAsRead,
    reactMessage,
    editMessage,
    recallMessage,
    pinMessage,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'ALL' | 'UNREAD' | 'TEAMS' | 'DIRECT'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('general');
  const [inputContent, setInputContent] = useState('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [imageCompressionInfo, setImageCompressionInfo] = useState<{ original: number; compressed: number } | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [showTaskSelector, setShowTaskSelector] = useState(false);
  const [taskSearchQuery, setTaskSearchQuery] = useState('');
  const [previewImageModal, setPreviewImageModal] = useState<string | null>(null);

  // Nâng cấp: Reply, Edit, Pin, Mention, Info Panel, Scroll button
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [infoTab, setInfoTab] = useState<'SEARCH' | 'MEDIA' | 'MEMBERS'>('SEARCH');
  const [channelSearchQuery, setChannelSearchQuery] = useState('');
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [selectedMentions, setSelectedMentions] = useState<string[]>([]);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Danh sách hội thoại (tự động sắp xếp: Kênh chung -> Tổ đội -> 1-1 theo tin nhắn mới nhất)
  const conversations: ConversationItem[] = useMemo(() => {
    const list: ConversationItem[] = [];

    // 1. Kênh chung
    const generalMessages = messages.filter((m) => m.channelId === 'general');
    const generalUnread = generalMessages.filter(
      (m) => m.senderId !== currentUser.id && !m.readBy?.includes(currentUser.id)
    ).length;

    list.push({
      id: 'general',
      type: 'GENERAL',
      title: 'Kênh Thông Báo Chung',
      subtitle: `${users.length} nhân sự • Toàn bộ phận`,
      unreadCount: generalUnread,
      lastMessage: generalMessages[generalMessages.length - 1],
    });

    // 2. Kênh Tổ / Đội
    const leadership = isChatLeadership(currentUser);
    const visibleTeams = leadership
      ? teams
      : teams.filter((team) => team.memberIds.includes(currentUser.id));

    const teamItems: ConversationItem[] = visibleTeams.map((team) => {
      const teamMessages = messages.filter((m) => m.channelId === team.id);
      const isMember = team.memberIds.includes(currentUser.id);
      const teamUnread = teamMessages.filter(
        (m) => m.senderId !== currentUser.id && !m.readBy?.includes(currentUser.id)
      ).length;

      return {
        id: team.id,
        type: 'TEAM',
        title: team.name,
        subtitle: `${team.memberIds.length} thành viên${isMember ? ' • Tổ của bạn' : ''}`,
        unreadCount: teamUnread,
        lastMessage: teamMessages[teamMessages.length - 1],
        isOwnTeam: isMember,
      };
    });

    teamItems.sort((a, b) => {
      if (a.isOwnTeam !== b.isOwnTeam) return a.isOwnTeam ? -1 : 1;
      const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
      const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
      return tb - ta;
    });
    list.push(...teamItems);

    // 3. Direct 1-1
    const directItems: ConversationItem[] = users
      .filter((u) => u.id !== currentUser.id)
      .map((u) => {
        const directChannelId = getDirectChannelId(currentUser.id, u.id);
        const directMessages = messages.filter((m) => m.channelId === directChannelId);
        const directUnread = directMessages.filter(
          (m) => m.senderId !== currentUser.id && !m.readBy?.includes(currentUser.id)
        ).length;

        return {
          id: directChannelId,
          type: 'DIRECT',
          title: getPersonalName(u.name, false),
          subtitle: getLevelInfo(u).label,
          avatar: u.avatar,
          recipientUser: u,
          unreadCount: directUnread,
          lastMessage: directMessages[directMessages.length - 1],
        };
      });

    directItems.sort((a, b) => {
      if (a.unreadCount > 0 && b.unreadCount === 0) return -1;
      if (b.unreadCount > 0 && a.unreadCount === 0) return 1;
      const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
      const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return a.title.localeCompare(b.title, 'vi');
    });
    list.push(...directItems);

    return list;
  }, [messages, currentUser, teams, users]);

  const totalUnreadConversations = useMemo(
    () => conversations.filter((c) => c.unreadCount > 0).length,
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    return conversations.filter((item) => {
      if (activeTab === 'UNREAD' && item.unreadCount === 0) return false;
      if (activeTab === 'TEAMS' && item.type !== 'TEAM') return false;
      if (activeTab === 'DIRECT' && item.type !== 'DIRECT') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchSubtitle = item.subtitle.toLowerCase().includes(q);
        const matchLastMsg = item.lastMessage?.content?.toLowerCase().includes(q);
        return matchTitle || matchSubtitle || matchLastMsg;
      }
      return true;
    });
  }, [conversations, activeTab, searchQuery]);

  const currentConversation = conversations.find((c) => c.id === selectedChannelId) || conversations[0];
  const canAccess = canUserAccessChannel(currentUser, selectedChannelId, teams);

  const activeMessages = useMemo(
    () => (canAccess ? messages.filter((m) => m.channelId === selectedChannelId) : []),
    [canAccess, messages, selectedChannelId]
  );

  const pinnedMessages = useMemo(
    () => activeMessages.filter((m) => m.isPinned && !m.isRecalled),
    [activeMessages]
  );

  const channelMediaMessages = useMemo(
    () => activeMessages.filter((m) => Boolean(m.imageUrl) && !m.isRecalled).reverse(),
    [activeMessages]
  );

  const channelMembers = useMemo(() => {
    if (currentConversation.type === 'GENERAL') return users;
    if (currentConversation.type === 'TEAM') {
      const team = teams.find((t) => t.id === currentConversation.id);
      if (!team) return [];
      return users.filter((u) => team.memberIds.includes(u.id));
    }
    return currentConversation.recipientUser ? [currentUser, currentConversation.recipientUser] : [currentUser];
  }, [currentConversation, users, teams, currentUser]);

  const filteredChannelMessages = useMemo(() => {
    const q = channelSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return activeMessages
      .filter((m) => !m.isRecalled && (m.content.toLowerCase().includes(q) || m.taskTitle?.toLowerCase().includes(q)))
      .reverse();
  }, [activeMessages, channelSearchQuery]);

  const filteredTasksForTag = useMemo(() => {
    const q = taskSearchQuery.trim().toLowerCase();
    const list = q ? tasks.filter((t) => t.title.toLowerCase().includes(q)) : tasks;
    return list.slice(0, 20);
  }, [tasks, taskSearchQuery]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null || currentConversation.type === 'DIRECT') return [];
    const q = mentionQuery.toLowerCase();
    return channelMembers
      .filter((u) => u.id !== currentUser.id)
      .filter((u) => getPersonalName(u.name, false).toLowerCase().includes(q))
      .slice(0, 6);
  }, [mentionQuery, channelMembers, currentConversation.type, currentUser.id]);

  // Đánh dấu đã đọc khi mở kênh hoặc có tin mới
  useEffect(() => {
    if (selectedChannelId && canAccess) {
      markChannelAsRead(selectedChannelId);
    }
  }, [selectedChannelId, activeMessages.length, canAccess]);

  // Cuộn xuống cuối khi đổi kênh hoặc gửi/nhận tin mới
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedChannelId, activeMessages.length]);

  // Reset trạng thái phụ khi chuyển kênh
  useEffect(() => {
    setReplyingTo(null);
    setEditingMsg(null);
    setMentionQuery(null);
    setSelectedMentions([]);
    setChannelSearchQuery('');
  }, [selectedChannelId]);

  const handleScrollStream = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 240);
  };

  const scrollToMessage = (messageId: string) => {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-blue-400', 'rounded-2xl');
      setTimeout(() => el.classList.remove('ring-2', 'ring-blue-400', 'rounded-2xl'), 1600);
    }
  };

  const processImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      alert('Vui lòng chỉ chọn tệp hình ảnh!');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      alert('Vui lòng chọn ảnh dung lượng dưới 25MB!');
      return;
    }
    setIsCompressingImage(true);
    try {
      const res = await compressImage(file);
      setAttachedImage(res.dataUrl);
      setImageCompressionInfo(
        res.originalSize > res.compressedSize
          ? { original: res.originalSize, compressed: res.compressedSize }
          : null
      );
    } catch (err) {
      alert('Không thể nén hình ảnh: ' + err);
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await processImageFile(file);
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageItem = items.find((it) => it.type.startsWith('image/'));
    if (imageItem) {
      const file = imageItem.getAsFile();
      if (file) {
        e.preventDefault();
        await processImageFile(file);
      }
    }
  };

  const handleInputChange = (val: string) => {
    setInputContent(val);
    const match = val.match(/@([^\s@]*)$/);
    if (match && currentConversation.type !== 'DIRECT') {
      setMentionQuery(match[1]);
    } else {
      setMentionQuery(null);
    }
  };

  const handleSelectMention = (user: User) => {
    const displayName = getPersonalName(user.name, false);
    const updated = inputContent.replace(/@([^\s@]*)$/, `@${displayName} `);
    setInputContent(updated);
    setSelectedMentions((prev) => (prev.includes(user.id) ? prev : [...prev, user.id]));
    setMentionQuery(null);
    textareaRef.current?.focus();
  };

  const handleSend = () => {
    if (isCompressingImage) return;

    if (editingMsg) {
      if (!inputContent.trim()) return;
      editMessage(editingMsg.id, inputContent.trim());
      setEditingMsg(null);
      setInputContent('');
      return;
    }

    if (!inputContent.trim() && !attachedImage) return;

    let recipientId: string | undefined = undefined;
    if (currentConversation.type === 'DIRECT' && currentConversation.recipientUser) {
      recipientId = currentConversation.recipientUser.id;
    }

    const linkedTask = tasks.find((t) => t.id === selectedTaskId);

    sendMessage({
      channelType: currentConversation.type,
      channelId: selectedChannelId,
      recipientId,
      content: inputContent.trim(),
      imageUrl: attachedImage || undefined,
      taskId: linkedTask?.id,
      taskTitle: linkedTask?.title,
      replyTo: replyingTo
        ? {
            id: replyingTo.id,
            senderName: replyingTo.senderName,
            content: replyingTo.content || (replyingTo.imageUrl ? '[Hình ảnh]' : ''),
            imageUrl: replyingTo.imageUrl,
          }
        : undefined,
      mentions: selectedMentions.length > 0 ? selectedMentions : undefined,
    });

    setInputContent('');
    setAttachedImage(null);
    setImageCompressionInfo(null);
    setSelectedTaskId('');
    setShowTaskSelector(false);
    setReplyingTo(null);
    setSelectedMentions([]);
    setMentionQuery(null);
  };

  const handleCopyMessage = (msg: ChatMessage) => {
    if (!msg.content) return;
    navigator.clipboard.writeText(msg.content);
    setCopiedMsgId(msg.id);
    setTimeout(() => setCopiedMsgId(null), 1800);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[calc(100dvh-11.5rem)] md:h-[calc(100vh-11rem)] min-h-[460px] sm:min-h-[580px]">
      <div className="flex-1 flex overflow-hidden relative">
        {/* CỘT TRÁI: Danh sách hội thoại */}
        <div
          className={`w-full md:w-80 lg:w-88 border-r border-slate-200 flex flex-col bg-slate-50/50 shrink-0 ${
            selectedChannelId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-3.5 border-b border-slate-200 bg-white space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 leading-tight">Hộp Thư Điều Hành</h2>
                  <p className="text-[11px] text-slate-500">Trao đổi nội bộ bảo mật</p>
                </div>
              </div>
              {totalUnreadConversations > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                  {totalUnreadConversations} chưa đọc
                </span>
              )}
            </div>

            {/* Tìm kiếm hội thoại */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kênh, tên đồng nghiệp..."
                className="w-full pl-9 pr-8 py-1.5 bg-slate-100 rounded-xl text-xs text-slate-800 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:bg-white transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2 text-slate-500 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Tabs lọc */}
            <div className="flex items-center p-1 bg-slate-100 rounded-xl gap-1 text-[11px] font-semibold">
              {[
                { key: 'ALL', label: 'Tất cả' },
                { key: 'UNREAD', label: 'Chưa đọc' },
                { key: 'TEAMS', label: 'Tổ / Đội' },
                { key: 'DIRECT', label: '1-1' },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key as any)}
                  className={`flex-1 py-1 rounded-lg text-center transition-all cursor-pointer ${
                    activeTab === t.key ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-xs">Không có cuộc trò chuyện phù hợp</p>
              </div>
            ) : (
              filteredConversations.map((item) => {
                const isSelected = item.id === selectedChannelId;
                const lastPreview = item.lastMessage?.isRecalled
                  ? 'Tin nhắn đã thu hồi'
                  : item.lastMessage?.content || (item.lastMessage?.imageUrl ? '[Hình ảnh]' : '');

                return (
                  <button
                    key={item.id}
                    onClick={() => setSelectedChannelId(item.id)}
                    className={`w-full p-3 flex items-start space-x-3 text-left transition-colors relative cursor-pointer ${
                      isSelected ? 'bg-blue-50/90 border-l-4 border-blue-600' : 'hover:bg-slate-100/70 bg-white'
                    }`}
                  >
                    <div className="relative shrink-0">
                      {item.type === 'GENERAL' ? (
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
                          <Globe className="w-5 h-5" />
                        </div>
                      ) : item.type === 'TEAM' ? (
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-xs">
                          <Users className="w-5 h-5" />
                        </div>
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center border border-slate-200">
                          {item.title.split(' ').slice(-1)[0]?.slice(0, 2).toUpperCase() || <UserIcon className="w-4 h-4" />}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-0.5">
                        <h3 className={`text-xs truncate ${isSelected || item.unreadCount > 0 ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>
                          {item.title}
                        </h3>
                        {item.lastMessage && (
                          <span className="text-[10px] text-slate-500 ml-1 shrink-0">
                            {new Date(item.lastMessage.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-500 truncate mb-0.5">{item.subtitle}</p>

                      {item.lastMessage ? (
                        <p className={`text-[11px] truncate ${item.unreadCount > 0 ? 'font-semibold text-slate-800' : 'text-slate-500'}`}>
                          <span className="text-slate-500 font-medium">{item.lastMessage.senderName}: </span>
                          <span>{lastPreview}</span>
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 italic">Chưa có tin nhắn</p>
                      )}
                    </div>

                    {item.unreadCount > 0 && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold shadow-xs">
                        {item.unreadCount > 9 ? '9+' : item.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* CỘT GIỮA: Phòng chat đang mở */}
        <div className={`flex-1 flex flex-col bg-white min-w-0 ${!selectedChannelId ? 'hidden md:flex' : 'flex'}`}>
          {/* Header phòng chat */}
          <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between bg-white/95 backdrop-blur-xs z-10 shrink-0">
            <div className="flex items-center space-x-3 min-w-0">
              <button
                onClick={() => setSelectedChannelId('')}
                className="md:hidden p-1.5 -ml-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="relative shrink-0">
                {currentConversation.type === 'GENERAL' ? (
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                    <Globe className="w-4 h-4" />
                  </div>
                ) : currentConversation.type === 'TEAM' ? (
                  <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                ) : (
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center border border-slate-200">
                    {currentConversation.title.split(' ').slice(-1)[0]?.slice(0, 2).toUpperCase() || <UserIcon className="w-4 h-4" />}
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <h2 className="text-sm font-bold text-slate-900 truncate">{currentConversation.title}</h2>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold border border-slate-200 shrink-0">
                    {currentConversation.type === 'GENERAL' ? 'Kênh chung' : currentConversation.type === 'TEAM' ? 'Tổ / Đội' : 'Riêng tư 1-1'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate">{currentConversation.subtitle}</p>
              </div>
            </div>

            <div className="flex items-center space-x-1.5">
              <button
                onClick={() => {
                  setInfoTab('SEARCH');
                  setShowInfoPanel(!showInfoPanel);
                }}
                title="Tìm tin nhắn & Thông tin kênh"
                className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                  showInfoPanel
                    ? 'bg-blue-50 text-blue-600 border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Info className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Thanh tin nhắn đã ghim */}
          {pinnedMessages.length > 0 && (
            <div className="px-4 py-2 bg-amber-50/90 border-b border-amber-200 flex items-center justify-between gap-2 text-xs shrink-0">
              <button
                type="button"
                onClick={() => scrollToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
                className="flex items-center gap-2 min-w-0 text-left hover:underline cursor-pointer"
              >
                <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="font-bold text-amber-900 shrink-0">Đã ghim ({pinnedMessages.length}):</span>
                <span className="text-amber-800 truncate">
                  {pinnedMessages[pinnedMessages.length - 1].senderName}:{' '}
                  {pinnedMessages[pinnedMessages.length - 1].content || '[Hình ảnh]'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => pinMessage(pinnedMessages[pinnedMessages.length - 1].id)}
                className="text-[11px] text-amber-700 hover:text-amber-950 font-semibold shrink-0 cursor-pointer"
                title="Bỏ ghim tin này"
              >
                Bỏ ghim
              </button>
            </div>
          )}

          {/* Luồng tin nhắn */}
          <div
            ref={messagesContainerRef}
            onScroll={handleScrollStream}
            className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/50 relative"
          >
            {activeMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-slate-700">Chưa có tin nhắn nào trong kênh này</h4>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  Hãy gửi lời chào, dán ảnh (`Ctrl+V` / `Cmd+V`) hoặc gắn thẻ công việc để bắt đầu trao đổi.
                </p>
              </div>
            ) : (
              activeMessages.map((msg, index) => {
                const isMe = msg.senderId === currentUser.id;
                const prevMsg = index > 0 ? activeMessages[index - 1] : null;
                const currentDay = formatDayLabel(msg.createdAt);
                const prevDay = prevMsg ? formatDayLabel(prevMsg.createdAt) : null;
                const showDayDivider = currentDay !== prevDay;

                const isGroupedWithPrev =
                  !showDayDivider &&
                  prevMsg &&
                  prevMsg.senderId === msg.senderId &&
                  new Date(msg.createdAt).getTime() - new Date(prevMsg.createdAt).getTime() < 5 * 60 * 1000;

                const senderUser = users.find((u) => u.id === msg.senderId);
                const levelInfo = getLevelInfo(senderUser, msg.senderLevel);

                const readers = (msg.readBy || []).filter((uid) => uid !== msg.senderId);
                const isReadBySomeone = readers.length > 0;
                const readerNames = readers
                  .map((uid) => getPersonalName(users.find((u) => u.id === uid)?.name || '', false))
                  .filter(Boolean)
                  .join(', ');

                const reactionEntries = Object.entries(msg.reactions || {}).filter(([, list]) => list.length > 0);
                const linkedTaskObj = msg.taskId ? tasks.find((t) => t.id === msg.taskId) : undefined;

                return (
                  <React.Fragment key={msg.id || index}>
                    {showDayDivider && (
                      <div className="flex justify-center my-3">
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-200/70 px-3 py-1 rounded-full">
                          {currentDay}
                        </span>
                      </div>
                    )}

                    <div
                      id={`chat-msg-${msg.id}`}
                      className={`group flex items-end gap-2 transition-all ${isMe ? 'justify-end' : 'justify-start'} ${
                        isGroupedWithPrev ? 'mt-0.5' : 'mt-2.5'
                      }`}
                    >
                      <div className={`max-w-[85%] sm:max-w-md md:max-w-lg flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        {!isMe && !isGroupedWithPrev && (
                          <div className="flex items-center space-x-1.5 px-1 mb-1">
                            <span className="text-[11px] font-bold text-slate-800">{msg.senderName}</span>
                            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${levelInfo.badge}`}>
                              {levelInfo.label}
                            </span>
                          </div>
                        )}

                        <div className={`flex items-center gap-1.5 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                          {/* Bong bóng tin nhắn (chạm trên mobile để mở thanh thao tác) */}
                          <div
                            onClick={() => {
                              if (!msg.isRecalled) {
                                setActiveActionMsgId((prev) => (prev === msg.id ? null : msg.id));
                              }
                            }}
                            className={`rounded-2xl p-3 shadow-2xs space-y-2 ${
                              msg.isRecalled
                                ? 'bg-slate-100 border border-slate-200 text-slate-500 italic'
                                : isMe
                                  ? 'bg-blue-600 text-white rounded-br-xs'
                                  : 'bg-white border border-slate-200 text-slate-800 rounded-bl-xs'
                            }`}
                          >
                            {msg.isRecalled ? (
                              <p className="text-xs">Tin nhắn đã được thu hồi</p>
                            ) : (
                              <>
                                {/* Trích dẫn tin nhắn trả lời */}
                                {msg.replyTo && (
                                  <button
                                    type="button"
                                    onClick={() => scrollToMessage(msg.replyTo!.id)}
                                    className={`w-full text-left p-2 rounded-xl border-l-2 text-[11px] cursor-pointer ${
                                      isMe
                                        ? 'bg-blue-700/60 border-blue-200 text-blue-100'
                                        : 'bg-slate-100 border-blue-500 text-slate-600'
                                    }`}
                                  >
                                    <span className="font-bold block truncate">{msg.replyTo.senderName}</span>
                                    <span className="truncate block opacity-90">{msg.replyTo.content || '[Hình ảnh]'}</span>
                                  </button>
                                )}

                                {/* Thẻ công việc liên kết (Bấm để mở chi tiết) */}
                                {msg.taskId && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (linkedTaskObj && onOpenTask) onOpenTask(linkedTaskObj);
                                    }}
                                    className={`w-full text-left p-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors ${
                                      linkedTaskObj && onOpenTask ? 'cursor-pointer hover:opacity-90' : ''
                                    } ${
                                      isMe ? 'bg-blue-700/60 text-blue-100' : 'bg-blue-50 text-blue-900 border border-blue-100'
                                    }`}
                                  >
                                    <div className="flex items-center space-x-2 min-w-0">
                                      <CheckSquare className={`w-3.5 h-3.5 shrink-0 ${isMe ? 'text-blue-200' : 'text-blue-600'}`} />
                                      <div className="min-w-0">
                                        <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 block">
                                          Việc liên kết
                                        </span>
                                        <span className="font-semibold truncate block">{msg.taskTitle || 'Chi tiết công việc'}</span>
                                      </div>
                                    </div>
                                    {linkedTaskObj && onOpenTask && <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75" />}
                                  </button>
                                )}

                                {/* Ảnh đính kèm */}
                                {msg.imageUrl && (
                                  <div className="rounded-xl overflow-hidden cursor-pointer">
                                    <img
                                      src={msg.imageUrl}
                                      alt="Đính kèm"
                                      onClick={() => setPreviewImageModal(msg.imageUrl || null)}
                                      className="w-full max-h-60 object-cover rounded-xl hover:opacity-95 transition-opacity"
                                    />
                                  </div>
                                )}

                                {/* Nội dung text */}
                                {msg.content && (
                                  <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed break-words">
                                    {msg.content}
                                  </p>
                                )}

                                {/* Thời gian & Đã xem */}
                                <div
                                  className={`flex items-center justify-end space-x-1 text-[10px] ${
                                    isMe ? 'text-blue-100' : 'text-slate-500'
                                  }`}
                                >
                                  {msg.isPinned && <Pin className="w-2.5 h-2.5 opacity-80" />}
                                  {msg.editedAt && <span className="italic opacity-80">(đã sửa)</span>}
                                  <span>
                                    {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                  {isMe && (
                                    <span title={isReadBySomeone ? `Đã xem: ${readerNames}` : 'Đã gửi'}>
                                      {isReadBySomeone ? (
                                        <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                                      ) : (
                                        <Check className="w-3 h-3 text-blue-100" />
                                      )}
                                    </span>
                                  )}
                                </div>
                              </>
                            )}
                          </div>

                          {/* Thanh hành động nhanh khi hover (desktop) hoặc chạm (mobile) */}
                          {!msg.isRecalled && (
                            <div
                              className={`transition-opacity flex items-center bg-white border border-slate-200 rounded-full px-1.5 py-0.5 shadow-sm gap-0.5 shrink-0 ${
                                activeActionMsgId === msg.id
                                  ? 'opacity-100'
                                  : 'opacity-0 pointer-events-none sm:pointer-events-auto sm:group-hover:opacity-100 sm:focus-within:opacity-100'
                              }`}
                            >
                              {QUICK_REACTIONS.slice(0, 3).map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => reactMessage(msg.id, em)}
                                  className="text-xs hover:scale-125 transition-transform px-1 cursor-pointer"
                                  title={`Thả ${em}`}
                                >
                                  {em}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingTo(msg);
                                  setEditingMsg(null);
                                  textareaRef.current?.focus();
                                }}
                                className="p-1 text-slate-500 hover:text-blue-600 rounded-full cursor-pointer"
                                title="Trả lời"
                              >
                                <Reply className="w-3 h-3" />
                              </button>
                              {msg.content && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg)}
                                  className="p-1 text-slate-500 hover:text-blue-600 rounded-full cursor-pointer"
                                  title="Sao chép"
                                >
                                  {copiedMsgId === msg.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => pinMessage(msg.id)}
                                className="p-1 text-slate-500 hover:text-amber-600 rounded-full cursor-pointer"
                                title={msg.isPinned ? 'Bỏ ghim' : 'Ghim tin nhắn'}
                              >
                                {msg.isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                              </button>
                              {isMe && msg.content && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsg(msg);
                                    setReplyingTo(null);
                                    setInputContent(msg.content);
                                    textareaRef.current?.focus();
                                  }}
                                  className="p-1 text-slate-500 hover:text-blue-600 rounded-full cursor-pointer"
                                  title="Chỉnh sửa"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              )}
                              {(isMe || currentUser.role === 'ADMIN') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (window.confirm('Thu hồi tin nhắn này?')) {
                                      recallMessage(msg.id);
                                    }
                                  }}
                                  className="p-1 text-slate-500 hover:text-rose-600 rounded-full cursor-pointer"
                                  title="Thu hồi tin nhắn"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Hiển thị cảm xúc đã thả */}
                        {reactionEntries.length > 0 && !msg.isRecalled && (
                          <div className="flex flex-wrap gap-1 mt-1 px-1">
                            {reactionEntries.map(([emoji, uids]) => {
                              const reactedByMe = uids.includes(currentUser.id);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => reactMessage(msg.id, emoji)}
                                  className={`text-[11px] px-2 py-0.5 rounded-full border flex items-center gap-1 transition-colors cursor-pointer ${
                                    reactedByMe
                                      ? 'bg-blue-50 border-blue-300 text-blue-700 font-bold'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span>{uids.length}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })
            )}
            <div ref={messagesEndRef} />

            {/* Nút cuộn xuống tin mới nhất */}
            {showScrollBottom && (
              <button
                type="button"
                onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
                className="sticky bottom-3 left-1/2 -translate-x-1/2 bg-white/95 hover:bg-white text-blue-600 border border-blue-200 shadow-md rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer z-10"
              >
                <ArrowDown className="w-3.5 h-3.5" />
                <span>Tin mới nhất</span>
              </button>
            )}
          </div>

          {/* Thanh phản hồi nhanh */}
          <div className="px-3 py-1.5 bg-slate-100/70 border-t border-slate-200 flex items-center space-x-1.5 overflow-x-auto no-scrollbar shrink-0">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0 flex items-center space-x-1 mr-1">
              <Sparkles className="w-3 h-3 text-amber-500" />
              <span>Nhanh:</span>
            </span>
            {QUICK_CHIPS.map((chip, idx) => (
              <button
                key={idx}
                onClick={() => setInputContent((prev) => (prev ? `${prev} - ${chip}` : chip))}
                className="shrink-0 text-[11px] font-medium bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-600 px-2.5 py-1 rounded-full border border-slate-200 transition-colors shadow-2xs cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Thanh xem trước Reply / Edit / Ảnh / Việc */}
          {(replyingTo || editingMsg || isCompressingImage || attachedImage || selectedTaskId) && (
            <div className="px-4 py-2 bg-blue-50/70 border-t border-blue-200 space-y-1.5 shrink-0">
              {replyingTo && (
                <div className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-xl border border-blue-200 text-xs">
                  <div className="min-w-0 flex items-center gap-2">
                    <Reply className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-bold text-blue-900">Đang trả lời {replyingTo.senderName}: </span>
                      <span className="text-slate-600 truncate">{replyingTo.content || '[Hình ảnh]'}</span>
                    </div>
                  </div>
                  <button onClick={() => setReplyingTo(null)} className="text-slate-500 hover:text-rose-500 cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {editingMsg && (
                <div className="flex items-center justify-between gap-2 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200 text-xs">
                  <div className="min-w-0 flex items-center gap-2">
                    <Pencil className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="font-bold text-amber-900">Đang chỉnh sửa tin nhắn</span>
                  </div>
                  <button
                    onClick={() => {
                      setEditingMsg(null);
                      setInputContent('');
                    }}
                    className="text-slate-500 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {(isCompressingImage || attachedImage || selectedTaskId) && (
                <div className="flex items-center space-x-3 overflow-hidden">
                  {isCompressingImage && (
                    <div className="flex items-center space-x-1.5 text-xs text-blue-700 font-medium animate-pulse">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Đang nén ảnh tự động...</span>
                    </div>
                  )}
                  {attachedImage && (
                    <div className="flex items-center space-x-2 shrink-0">
                      <div className="relative shrink-0">
                        <img src={attachedImage} alt="Preview" className="w-10 h-10 object-cover rounded-lg border border-blue-300" />
                        <button
                          onClick={() => {
                            setAttachedImage(null);
                            setImageCompressionInfo(null);
                          }}
                          className="absolute -top-1 -right-1 w-4 h-4 bg-rose-500 text-white rounded-full flex items-center justify-center text-[10px] cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                      {imageCompressionInfo && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          Đã nén còn {Math.max(1, Math.round(imageCompressionInfo.compressed / 1024))} KB
                        </span>
                      )}
                    </div>
                  )}
                  {selectedTaskId && (
                    <div className="flex items-center space-x-1 text-xs text-blue-800 bg-white px-2.5 py-1 rounded-lg border border-blue-200 truncate">
                      <CheckSquare className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="font-semibold truncate">
                        Gắn thẻ: {tasks.find((t) => t.id === selectedTaskId)?.title}
                      </span>
                      <button onClick={() => setSelectedTaskId('')} className="ml-1 text-slate-500 hover:text-rose-500 cursor-pointer">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Gợi ý @mention */}
          {mentionCandidates.length > 0 && (
            <div className="px-4 py-2 bg-white border-t border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
              <AtSign className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              {mentionCandidates.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleSelectMention(u)}
                  className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 shrink-0 cursor-pointer"
                >
                  {getPersonalName(u.name, false)}
                </button>
              ))}
            </div>
          )}

          {/* Bộ chọn công việc (có tìm kiếm) */}
          {showTaskSelector && (
            <div className="px-4 py-2.5 bg-white border-t border-slate-200 max-h-56 overflow-y-auto space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                <input
                  type="text"
                  value={taskSearchQuery}
                  onChange={(e) => setTaskSearchQuery(e.target.value)}
                  placeholder="Tìm tên công việc để gắn thẻ..."
                  className="flex-1 text-xs px-2.5 py-1.5 bg-slate-100 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20"
                />
                <button onClick={() => setShowTaskSelector(false)} className="text-slate-500 hover:text-slate-600 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {filteredTasksForTag.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">Không tìm thấy công việc nào</p>
              ) : (
                filteredTasksForTag.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setSelectedTaskId(t.id);
                      setShowTaskSelector(false);
                      setTaskSearchQuery('');
                    }}
                    className="w-full text-left p-2 rounded-lg hover:bg-blue-50 text-xs flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="font-semibold text-slate-800 truncate">{t.title}</span>
                    <span className="text-[10px] text-slate-500 shrink-0 ml-2">
                      {t.isDaily ? 'Hằng ngày' : 'Dự án'}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Thanh nhập tin nhắn */}
          <div className="p-3 bg-white border-t border-slate-200 flex items-end space-x-2 shrink-0">
            <input type="file" ref={fileInputRef} onChange={handleImageChange} accept="image/*" className="hidden" />

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isCompressingImage || Boolean(editingMsg)}
              className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
              title="Đính kèm ảnh (hoặc Ctrl+V để dán)"
            >
              <ImageIcon className="w-5 h-5" />
            </button>

            <button
              onClick={() => setShowTaskSelector(!showTaskSelector)}
              disabled={Boolean(editingMsg)}
              className={`p-2 rounded-xl transition-colors shrink-0 disabled:opacity-40 cursor-pointer ${
                selectedTaskId || showTaskSelector
                  ? 'text-blue-600 bg-blue-50'
                  : 'text-slate-500 hover:text-blue-600 hover:bg-blue-50'
              }`}
              title="Gắn thẻ công việc"
            >
              <CheckSquare className="w-5 h-5" />
            </button>

            <textarea
              ref={textareaRef}
              value={inputContent}
              onChange={(e) => handleInputChange(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                editingMsg
                  ? 'Sửa nội dung tin nhắn...'
                  : `Nhắn tin trong ${currentConversation.title}... (Enter gửi, @ nhắc tên, Ctrl+V dán ảnh)`
              }
              rows={1}
              className="flex-1 max-h-28 p-2 bg-slate-100 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:bg-white resize-none transition-all"
            />

            <button
              onClick={handleSend}
              disabled={isCompressingImage || (!inputContent.trim() && !attachedImage)}
              className="p-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-40 disabled:hover:bg-blue-600 transition-colors shadow-sm shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* CỘT PHẢI: Panel thông tin kênh & tìm kiếm */}
        {showInfoPanel && (
          <div className="w-full sm:w-80 border-l border-slate-200 bg-white flex flex-col absolute inset-y-0 right-0 z-20 lg:static shadow-xl lg:shadow-none">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">Thông tin kênh</span>
              <button
                onClick={() => setShowInfoPanel(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex border-b border-slate-200 px-3 pt-2 gap-1 text-[11px] font-bold shrink-0">
              {[
                { key: 'SEARCH', label: 'Tìm tin' },
                { key: 'MEDIA', label: `Ảnh (${channelMediaMessages.length})` },
                { key: 'MEMBERS', label: `Thành viên (${channelMembers.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => setInfoTab(t.key as any)}
                  className={`pb-2 px-2.5 border-b-2 transition-colors cursor-pointer ${
                    infoTab === t.key ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {infoTab === 'SEARCH' && (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={channelSearchQuery}
                      onChange={(e) => setChannelSearchQuery(e.target.value)}
                      placeholder="Tìm nội dung hoặc việc đã gửi..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-100 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  {!channelSearchQuery.trim() ? (
                    <p className="text-xs text-slate-500 text-center py-6">Nhập từ khóa để tìm trong kênh này</p>
                  ) : filteredChannelMessages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">Không tìm thấy tin nhắn nào</p>
                  ) : (
                    filteredChannelMessages.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => scrollToMessage(m.id)}
                        className="w-full text-left p-2.5 rounded-xl border border-slate-200 hover:bg-blue-50/70 transition-colors space-y-1 cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-bold text-slate-800">{m.senderName}</span>
                          <span className="text-slate-500">{new Date(m.createdAt).toLocaleDateString('vi-VN')}</span>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">{m.content || m.taskTitle}</p>
                      </button>
                    ))
                  )}
                </div>
              )}

              {infoTab === 'MEDIA' && (
                channelMediaMessages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">Chưa có hình ảnh nào được gửi</p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {channelMediaMessages.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setPreviewImageModal(m.imageUrl || null)}
                        className="aspect-square rounded-lg overflow-hidden border border-slate-200 hover:opacity-90 cursor-pointer"
                      >
                        <img src={m.imageUrl} alt="Media" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )
              )}

              {infoTab === 'MEMBERS' && (
                <div className="space-y-2">
                  {channelMembers.map((u) => {
                    const info = getLevelInfo(u);
                    return (
                      <div key={u.id} className="p-2 rounded-xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 truncate">{getPersonalName(u.name, false)}</span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${info.badge}`}>
                          {info.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal phóng to ảnh */}
      {previewImageModal && (
        <div
          onClick={() => setPreviewImageModal(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div className="relative max-w-3xl max-h-[90vh]">
            <img
              src={previewImageModal}
              alt="Ảnh phóng to"
              className="max-w-full max-h-[85vh] rounded-2xl object-contain shadow-2xl"
            />
            <button
              onClick={() => setPreviewImageModal(null)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white text-slate-800 flex items-center justify-center font-bold shadow-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
