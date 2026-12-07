import { ChatMessage, TeamGroup, User } from '@/types';

export function isChatLeadership(user: Pick<User, 'role' | 'level'>): boolean {
  return (
    user.role === 'ADMIN' ||
    user.role === 'MANAGER' ||
    user.level === 'LEVEL_1_MANAGER' ||
    user.level === 'LEVEL_2_SECRETARY'
  );
}

export function getDirectChannelId(userA: string, userB: string): string {
  return `direct--${[userA, userB].sort().join('--')}`;
}

export function canUserAccessChannel(
  user: Pick<User, 'id' | 'role' | 'level'>,
  channelId: string,
  teams: Pick<TeamGroup, 'id' | 'memberIds'>[]
): boolean {
  if (!user?.id || !channelId) return false;
  if (channelId === 'general') return true;

  if (channelId.startsWith('direct--')) {
    const parts = channelId.slice('direct--'.length).split('--');
    return parts.length === 2 && (parts[0] === user.id || parts[1] === user.id);
  }

  const team = teams.find((t) => t.id === channelId);
  if (team) {
    return team.memberIds.includes(user.id) || isChatLeadership(user);
  }

  return false;
}

export function canUserAccessMessage(
  user: Pick<User, 'id' | 'role' | 'level'>,
  msg: Pick<ChatMessage, 'channelType' | 'channelId' | 'senderId' | 'recipientId'>,
  teams: Pick<TeamGroup, 'id' | 'memberIds'>[]
): boolean {
  if (!user?.id || !msg) return false;
  if (msg.channelType === 'DIRECT') {
    if (msg.senderId === user.id || msg.recipientId === user.id) return true;
    return canUserAccessChannel(user, msg.channelId, teams);
  }
  return canUserAccessChannel(user, msg.channelId, teams);
}
