import { Timestamp } from 'firebase/firestore';

export interface UserProfile {
  uid: string;
  secretId: string;
  displayName: string;
  createdAt: Timestamp;
}

export interface FriendRequest {
  id?: string;
  fromUid: string;
  toUid: string;
  status: 'pending' | 'accepted';
  fromSecretId: string;
  toSecretId: string;
  timestamp: Timestamp;
}

export interface Message {
  id?: string;
  text?: string;
  senderId: string;
  timestamp: Timestamp;
  chatId: string;
  type: 'text' | 'image' | 'audio' | 'video';
  mediaUrl?: string;
  mediaName?: string;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}
