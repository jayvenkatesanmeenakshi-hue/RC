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
  getDoc
} from 'firebase/firestore';
import { signInAnonymously, onAuthStateChanged, User } from 'firebase/auth';
import { db, auth } from '../lib/firebase';
import { Message, OperationType } from '../types';
import { handleFirestoreError } from '../lib/error-handler';
import { motion, AnimatePresence } from 'motion/react';
import { Send, User as UserIcon, LogOut, Loader2, ChevronLeft } from 'lucide-react';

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
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchChatInfo = async () => {
      if (!user) return;
      const chatDoc = await getDoc(doc(db, 'chats', chatId));
      if (chatDoc.exists()) {
        const data = chatDoc.data();
        const otherUid = data.memberUids.find((u: string) => u !== user.uid);
        setOtherId(data.participants[otherUid]);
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
      await addDoc(collection(db, 'chats', chatId, 'messages'), messageData);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chats/${chatId}/messages`);
    }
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
                <div className={`
                  px-4 py-2 text-sm leading-relaxed
                  ${msg.senderId === user?.uid 
                    ? 'bg-sky-500/20 border border-sky-500/30 text-sky-50 rounded-[18px_18px_4px_18px]' 
                    : 'bg-white/10 text-slate-200 border border-white/5 rounded-[18px_18px_18px_4px]'}
                `}>
                  {msg.text}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Input Area */}
      <div className="absolute bottom-0 w-full glass p-4 border-b-0 border-x-0 bg-slate-950/40">
        <form onSubmit={sendMessage} className="flex gap-3 items-center">
          <input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Type a secure message..."
            className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500/50 transition-all placeholder:text-slate-500"
          />
          <motion.button
            whileTap={{ scale: 0.9 }}
            type="submit"
            disabled={!inputText.trim()}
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
