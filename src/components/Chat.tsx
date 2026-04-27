import React, { useState, useEffect, useRef } from 'react';
import { 
  collection, 
  addDoc, 
  query, 
  orderBy, 
  limit, 
  onSnapshot, 
  serverTimestamp,
  doc,
  getDoc,
  deleteDoc
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { signInAnonymously, onAuthStateChanged, User } from 'firebase/auth';
import { db, auth, storage } from '../lib/firebase';
import { Message, OperationType } from '../types';
import { handleFirestoreError } from '../lib/error-handler';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Send, 
  User as UserIcon, 
  LogOut, 
  Loader2, 
  ChevronLeft, 
  Paperclip, 
  Mic, 
  Download, 
  Play, 
  Square,
  Smile,
  Trash2
} from 'lucide-react';

interface ChatProps {
  chatId: string;
  onBack: () => void;
}

export const Chat: React.FC<ChatProps> = ({ chatId, onBack }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [otherId, setOtherId] = useState<string>('Remote');
  const [isRecording, setIsRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);

  const commonEmojis = ['❤️', '😂', '😘', '🔥', '✨', '🥺', '😭', '😍', '🥰', '🌹', '💖', '🧸', '🍭', '🎀', '💌', '🌸'];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    const fetchChatInfo = async () => {
      if (!user) return;
      try {
        const chatDoc = await getDoc(doc(db, 'chats', chatId));
        if (chatDoc.exists()) {
          const data = chatDoc.data();
          const otherUid = data.memberUids.find((u: string) => u !== user.uid);
          if (otherUid && data.participants && data.participants[otherUid]) {
            setOtherId(data.participants[otherUid]);
          }
        }
      } catch (err) {
        console.error("Fetch info error:", err);
      }
    };
    fetchChatInfo();
  }, [chatId, user]);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (u) => {
      if (u) {
        setUser(u);
        setLoading(false);
        setAuthError(null);
      } else {
        try {
          await signInAnonymously(auth);
        } catch (error: any) {
          console.error("Auth error:", error);
          if (error.code === 'auth/admin-restricted-operation') {
            setAuthError("Anonymous Auth is disabled. Please enable it in the Firebase Console.");
          } else {
            setAuthError("Failed to sign in. Please check your connection.");
          }
          setLoading(false);
        }
      }
    });

    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (!user) return;

    const messagesQuery = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('timestamp', 'asc'),
      limit(100)
    );

    const unsubscribeMessages = onSnapshot(messagesQuery, (snapshot) => {
      const msgs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Message[];
      setMessages(msgs);
      setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 100);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `chats/${chatId}/messages`);
    });

    return () => unsubscribeMessages();
  }, [user, chatId]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !user) return;

    const messageData = {
      text: inputText.trim(),
      senderId: user.uid,
      timestamp: serverTimestamp(),
      chatId: chatId
    };

    setInputText('');

    try {
      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        ...messageData,
        type: 'text'
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chats/${chatId}/messages`);
    }
  };

  const uploadFile = async (file: File | Blob, type: 'image' | 'audio' | 'video', name: string) => {
    if (!user) return;
    setUploading(true);
    try {
      const storageRef = ref(storage, `chats/${chatId}/${Date.now()}_${name}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      
      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: user.uid,
        timestamp: serverTimestamp(),
        chatId: chatId,
        type,
        mediaUrl: url,
        mediaName: name
      });
    } catch (error) {
      console.error("Upload error:", error);
      alert("Failed to upload media. Check your connection.");
    } finally {
      setUploading(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    let type: 'image' | 'video' = 'image';
    if (file.type.startsWith('video/')) type = 'video';
    else if (!file.type.startsWith('image/')) {
      alert("Only images and videos are supported via file picker.");
      return;
    }

    uploadFile(file, type, file.name);
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
        uploadFile(audioBlob, 'audio', 'voice_note.webm');
        stream.getTracks().forEach(track => track.stop());
      };

      recorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Mic error:", err);
      alert("Could not access microphone.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const downloadImage = async (url: string, name: string) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = name || 'image.jpg';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      console.error("Download error:", e);
      window.open(url, '_blank');
    }
  };

  const deleteMessage = async (messageId: string) => {
    if (!window.confirm('Delete this message?')) return;
    try {
      await deleteDoc(doc(db, 'chats', chatId, 'messages', messageId));
    } catch (error) {
      console.error("Delete error:", error);
    }
  };

  const addEmoji = (emoji: string) => {
    setInputText(prev => prev + emoji);
    setShowEmojiPicker(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#0f172a] text-white">
        <Loader2 className="animate-spin text-emerald-500" />
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[#0f172a] text-white p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-red-500/20 flex items-center justify-center mb-4">
          <LogOut size={32} className="text-red-500" />
        </div>
        <h2 className="text-lg font-bold mb-2">Configuration Required</h2>
        <p className="text-slate-400 text-sm mb-6 max-w-xs">
          {authError}
        </p>
        <button 
          onClick={onBack}
          className="px-6 py-2 bg-slate-800 rounded-full text-xs font-bold uppercase tracking-widest hover:bg-slate-700 transition-colors"
        >
          Return to Calculator
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#0f172a] text-slate-100 overflow-hidden relative">
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-900/20 via-transparent to-sky-900/20 pointer-events-none"></div>
      
      {/* Header */}
      <div className="glass h-16 flex items-center px-4 gap-3 border-t-0 border-x-0 z-10 shrink-0">
        <button 
          onClick={onBack}
          className="p-1 hover:bg-white/5 rounded-full transition-colors mr-1"
        >
          <ChevronLeft size={24} className="text-emerald-500" />
        </button>
        <div className="w-10 h-10 rounded-full bg-slate-800 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold shrink-0">
          {otherId.charAt(0)}
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-slate-100 leading-tight">Peer: {otherId}</h3>
          <p className="text-[10px] text-emerald-500 flex items-center gap-1 uppercase tracking-widest font-bold">
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
            Terminal Session
          </p>
        </div>
      </div>

      {/* Messages */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide pb-24"
      >
        <div className="text-[10px] text-center text-slate-500 mb-6 font-mono tracking-widest uppercase opacity-60">
          SESSION START
        </div>
        
        <AnimatePresence initial={false}>
          {messages.map((msg, i) => (
            <motion.div
              key={msg.id || i}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2 }}
              className={`flex flex-col ${msg.senderId === user?.uid ? 'items-end' : 'items-start'}`}
            >
              <div className={`flex flex-col max-w-[85%] ${msg.senderId === user?.uid ? 'items-end' : 'items-start'}`}>
                <div className="group relative flex items-center gap-2">
                  {msg.senderId === user?.uid && (
                    <button 
                      onClick={() => deleteMessage(msg.id!)}
                      className="opacity-0 group-hover:opacity-40 hover:!opacity-100 p-1 text-slate-500 hover:text-red-400 transition-all"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                  
                  <div className={`
                    px-4 py-2 text-sm leading-relaxed overflow-hidden
                    ${msg.senderId === user?.uid 
                      ? 'bg-sky-500/20 border border-sky-500/30 text-sky-50 rounded-[18px_18px_4px_18px]' 
                      : 'bg-white/10 text-slate-200 border border-white/5 rounded-[18px_18px_18px_4px]'}
                  `}>
                    {msg.type === 'text' && msg.text}
                    
                    {msg.type === 'image' && (
                      <div className="space-y-2">
                         <img src={msg.mediaUrl} alt="media" className="max-w-full rounded-lg shadow-lg border border-white/10" />
                         <button 
                          onClick={() => downloadImage(msg.mediaUrl!, msg.mediaName!)}
                          className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-tighter opacity-70 hover:opacity-100"
                         >
                           <Download size={12} /> Download
                         </button>
                      </div>
                    )}

                    {msg.type === 'audio' && (
                      <div className="flex items-center gap-2 py-1">
                        <Mic size={16} className="text-emerald-500" />
                        <audio controls src={msg.mediaUrl} className="h-8 max-w-[200px]" />
                      </div>
                    )}

                    {msg.type === 'video' && (
                      <video controls src={msg.mediaUrl} className="max-w-full rounded-lg shadow-lg" />
                    )}
                  </div>

                  {msg.senderId !== user?.uid && (
                    <button 
                      onClick={() => deleteMessage(msg.id!)}
                      className="opacity-0 group-hover:opacity-40 hover:!opacity-100 p-1 text-slate-500 hover:text-red-400 transition-all"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Input Area */}
      <div className="absolute bottom-0 w-full glass p-4 border-b-0 border-x-0 bg-slate-950/40">
        <form onSubmit={sendMessage} className="flex gap-2 items-center">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,video/*"
          />
          
          <button 
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 hover:bg-white/10 transition-all shrink-0"
          >
            <Paperclip size={18} />
          </button>

          <button 
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 ${isRecording ? 'bg-red-500 animate-pulse text-white' : 'bg-white/5 border border-white/10 text-slate-400 hover:bg-white/10'}`}
          >
            {isRecording ? <Square size={18} /> : <Mic size={18} />}
          </button>

          <div className="flex-1 relative flex items-center">
            {showEmojiPicker && (
              <motion.div 
                ref={emojiPickerRef}
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className="absolute bottom-full left-0 mb-4 p-3 glass border border-white/10 rounded-2xl grid grid-cols-4 gap-2 z-50 bg-[#0f172a]"
              >
                {commonEmojis.map(emoji => (
                  <button 
                    key={emoji}
                    type="button"
                    onClick={() => addEmoji(emoji)}
                    className="text-xl p-2 hover:bg-white/5 rounded-lg transition-colors"
                  >
                    {emoji}
                  </button>
                ))}
              </motion.div>
            )}

            <button 
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="absolute left-3 text-slate-500 hover:text-emerald-500 transition-colors z-10"
            >
              <Smile size={18} />
            </button>

            <input
              value={isRecording ? 'Recording voice note...' : inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isRecording || uploading}
              placeholder={uploading ? "Uploading..." : "Message..."}
              className="w-full bg-white/5 border border-white/10 rounded-full pl-10 pr-4 py-2 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500/50 transition-all placeholder:text-slate-500"
            />
            {uploading && (
               <div className="absolute right-4">
                 <Loader2 size={14} className="animate-spin text-emerald-500" />
               </div>
            )}
          </div>

          <motion.button
            whileTap={{ scale: 0.9 }}
            type="submit"
            disabled={(!inputText.trim() && !uploading) || isRecording}
            className="w-10 h-10 rounded-full bg-emerald-600 flex items-center justify-center text-white disabled:opacity-50 disabled:grayscale transition-all shadow-lg shadow-emerald-900/20"
          >
            <Send size={16} />
          </motion.button>
        </form>
        <div className="mt-4 w-24 h-1 bg-white/20 rounded-full mx-auto"></div>
      </div>
    </div>
  );
};
