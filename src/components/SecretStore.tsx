import React, { useState, useEffect } from 'react';
import { 
  User, 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import { UserProfile, FriendRequest, OperationType } from '../types';
import { db, auth } from '../lib/firebase';
import { 
  doc, 
  setDoc, 
  serverTimestamp, 
  collection, 
  query, 
  where, 
  getDocs, 
  addDoc,
  onSnapshot,
  updateDoc,
  deleteDoc,
  Timestamp,
  getDoc,
  writeBatch
} from 'firebase/firestore';
import { handleFirestoreError } from '../lib/error-handler';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  UserPlus, 
  MessageSquare, 
  Check, 
  X, 
  User as UserIcon, 
  ChevronLeft, 
  Loader2, 
  Bell,
  Mail,
  Lock,
  ArrowRight,
  LogOut
} from 'lucide-react';
import { Chat } from './Chat';

interface SecretStoreProps {
  user: User | null;
  profile: UserProfile | null;
  setProfile: (p: UserProfile | null) => void;
  onBack: () => void;
}

export const SecretStore: React.FC<SecretStoreProps> = ({ user, profile, setProfile, onBack }) => {
  const [authMode, setAuthMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');
  const [authId, setAuthId] = useState('');
  const [authPin, setAuthPin] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState<'CONTACTS' | 'REQUESTS' | 'SETTINGS' | 'CHAT'>('CONTACTS');
  const [searchId, setSearchId] = useState('');
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  
  // Settings PIN State
  const [newPin, setNewPin] = useState('');
  const [pinChangeMsg, setPinChangeMsg] = useState('');
  const [wipeLoading, setWipeLoading] = useState(false);
  
  // Setup ID state
  const [newSecretId, setNewSecretId] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');

  const [friends, setFriends] = useState<FriendRequest[]>([]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authId.length !== 8) {
      setError('ID must be 8 digits');
      return;
    }
    if (authPin.length < 4) {
      setError('PIN must be at least 4 digits');
      return;
    }
    
    setError('');
    setAuthLoading(true);
    const internalEmail = `${authId}@reliable-calc.internal`;

    try {
      if (authMode === 'SIGNUP') {
        if (!authDisplayName) {
          setError('Handle is required');
          return;
        }

        const userCred = await createUserWithEmailAndPassword(auth, internalEmail, authPin);
        
        const profileData: UserProfile = {
          uid: userCred.user.uid,
          secretId: authId,
          displayName: authDisplayName,
          createdAt: Timestamp.now()
        };
        await setDoc(doc(db, 'users', userCred.user.uid), profileData);
        setProfile(profileData);
      } else {
        await signInWithEmailAndPassword(auth, internalEmail, authPin);
      }
    } catch (err: any) {
      console.error('Auth Error:', err);
      if (err.code === 'auth/email-already-in-use') {
        setError('This ID is already registered');
      } else if (err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        setError('Invalid ID or PIN');
      } else {
        setError(err.message);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user || !profile) return;
    if (!window.confirm('PERMANENT ACTION: Delete your account and all associated data/chats?')) return;
    
    setLoading(true);
    try {
      console.log("Starting account purge for:", user.uid);
      
      // 1. Delete requests (Parallel)
      const [fromReqs, toReqs] = await Promise.all([
        getDocs(query(collection(db, 'requests'), where('fromUid', '==', user.uid))),
        getDocs(query(collection(db, 'requests'), where('toUid', '==', user.uid)))
      ]);
      
      const reqBatch = writeBatch(db);
      fromReqs.forEach(d => reqBatch.delete(d.ref));
      toReqs.forEach(d => reqBatch.delete(d.ref));
      await reqBatch.commit();
      console.log("Requests deleted");

      // 2. Delete chats and messages
      const chatsSnap = await getDocs(query(collection(db, 'chats'), where('memberUids', 'array-contains', user.uid)));
      await Promise.all(chatsSnap.docs.map(async (chatDoc) => {
        const msgs = await getDocs(collection(db, 'chats', chatDoc.id, 'messages'));
        const mBatch = writeBatch(db);
        msgs.forEach(m => mBatch.delete(m.ref));
        await mBatch.commit();
        await deleteDoc(chatDoc.ref);
      }));
      console.log("Chats and messages deleted");

      // 3. Delete user document
      await deleteDoc(doc(db, 'users', user.uid));
      console.log("Profile document deleted");

      // 4. Try to delete the Auth account itself (best effort, requires recent login)
      try {
        await user.delete();
        console.log("Auth user deleted");
      } catch (authErr) {
        console.warn("Could not delete auth user (requires recent login):", authErr);
      }

      // 5. Cleanup local state
      await signOut(auth);
      setProfile(null);
      onBack();
      alert('Your account and all associated data have been purged.');
    } catch (err: any) {
      console.error("Purge error:", err);
      alert('Purge failed: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleWipeAllData = async () => {
    if (!window.confirm('WARNING: THIS WILL DELETE ALL ACCOUNTS AND ALL CHATS PERMANENTLY. CONTINUE?')) return;
    
    setWipeLoading(true);
    try {
      console.log("Starting global app data wipe...");
      
      // 1. Delete all chats and their messages in parallel
      const chatsSnap = await getDocs(collection(db, 'chats'));
      await Promise.all(chatsSnap.docs.map(async (chatDoc) => {
        const msgsSnap = await getDocs(collection(db, 'chats', chatDoc.id, 'messages'));
        const msgBatch = writeBatch(db);
        msgsSnap.forEach(m => msgBatch.delete(m.ref));
        await msgBatch.commit();
        await deleteDoc(chatDoc.ref);
      }));
      console.log("All chats wiped");

      // 2. Delete users and requests
      const otherCols = ['users', 'requests'];
      for (const colName of otherCols) {
        const snap = await getDocs(collection(db, colName));
        const batch = writeBatch(db);
        snap.forEach(docSnap => batch.delete(docSnap.ref));
        await batch.commit();
        console.log(`Collection ${colName} wiped`);
      }

      alert('DATABASE COMPLETELY WIPED.');
      await signOut(auth);
      window.location.reload();
    } catch (err: any) {
      console.error("Wipe error:", err);
      alert('Wipe failed: ' + err.message);
    } finally {
      setWipeLoading(false);
    }
  };

  useEffect(() => {
    if (!user || !profile) return;
    
    const qPending = query(
      collection(db, 'requests'),
      where('toUid', '==', user.uid),
      where('status', '==', 'pending')
    );
    const unsubPending = onSnapshot(qPending, (snapshot) => {
      setRequests(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as FriendRequest)));
    });

    const qAcceptedFrom = query(
      collection(db, 'requests'),
      where('fromUid', '==', user.uid),
      where('status', '==', 'accepted')
    );
    const unsubAcceptedFrom = onSnapshot(qAcceptedFrom, (snap) => {
      const fromMe = snap.docs.map(d => ({ id: d.id, ...d.data() } as FriendRequest));
      setFriends(prev => {
         const fromOthers = prev.filter(f => f.toUid === user.uid);
         return [...fromMe, ...fromOthers];
      });
    });

    const qAcceptedTo = query(
      collection(db, 'requests'),
      where('toUid', '==', user.uid),
      where('status', '==', 'accepted')
    );
    const unsubAcceptedTo = onSnapshot(qAcceptedTo, (snap) => {
      const toMe = snap.docs.map(d => ({ id: d.id, ...d.data() } as FriendRequest));
      setFriends(prev => {
         const fromMe = prev.filter(f => f.fromUid === user.uid);
         return [...toMe, ...fromMe];
      });
    });

    return () => { unsubPending(); unsubAcceptedFrom(); unsubAcceptedTo(); };
  }, [user, profile]);

  const openChatWithFriend = async (friend: FriendRequest) => {
    setLoading(true);
    try {
      const q = query(collection(db, 'chats'), where('memberUids', 'array-contains', user?.uid));
      const snap = await getDocs(q);
      const otherUid = friend.fromUid === user?.uid ? friend.toUid : friend.fromUid;
      const chatDoc = snap.docs.find(d => (d.data().memberUids as string[]).includes(otherUid));
      if (chatDoc) {
        setActiveChatId(chatDoc.id);
        setActiveTab('CHAT');
      }
    } finally {
      setLoading(false);
    }
  };

  const searchUser = async () => {
    if (searchId.length !== 8) return;
    setLoading(true);
    try {
      const q = query(collection(db, 'users'), where('secretId', '==', searchId));
      const snap = await getDocs(q);
      setSearchResults(snap.docs.map(d => d.data() as UserProfile).filter(u => u.uid !== user?.uid));
    } finally {
      setLoading(false);
    }
  };

  const sendRequest = async (target: UserProfile) => {
    if (!user || !profile) return;
    try {
      await addDoc(collection(db, 'requests'), {
        fromUid: user.uid,
        toUid: target.uid,
        status: 'pending',
        fromSecretId: profile.secretId,
        toSecretId: target.secretId,
        timestamp: serverTimestamp()
      });
      alert('Request sent!');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'requests');
    }
  };

  const acceptRequest = async (req: FriendRequest) => {
    try {
      const chatRef = await addDoc(collection(db, 'chats'), {
        memberUids: [req.fromUid, req.toUid],
        participants: { [req.fromUid]: req.fromSecretId, [req.toUid]: req.toSecretId },
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'requests', req.id!), { status: 'accepted' });
      setActiveChatId(chatRef.id);
      setActiveTab('CHAT');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'requests');
    }
  };

  if (!user) {
    return (
      <div className="flex flex-col h-screen bg-[#0f172a] text-white p-6 justify-center items-center relative">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-900/20 via-transparent to-sky-900/20 pointer-events-none"></div>
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="w-full max-w-sm glass rounded-3xl p-8 space-y-8 z-10" >
          <div className="text-center">
            <div className="w-16 h-16 bg-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-emerald-900/40">
              <Lock className="text-white" size={32} />
            </div>
            <h1 className="text-2xl font-bold tracking-tight mb-2">
              {authMode === 'LOGIN' ? 'Welcome Back' : 'Create Account'}
            </h1>
          </div>
          <form onSubmit={handleAuth} className="space-y-4">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
              <input 
                type="text" 
                value={authId} 
                onChange={e => setAuthId(e.target.value.replace(/\D/g, '').slice(0, 8))} 
                placeholder="Terminal 8-Digit ID" 
                className="w-full bg-white/5 border border-white/10 rounded-2xl pl-12 pr-4 py-3 placeholder:text-slate-600 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            {authMode === 'SIGNUP' && (
              <div className="relative">
                <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
                <input 
                  type="text" 
                  value={authDisplayName} 
                  onChange={e => setAuthDisplayName(e.target.value)} 
                  placeholder="Secret Handle" 
                  className="w-full bg-white/5 border border-white/10 rounded-2xl pl-12 pr-4 py-3 placeholder:text-slate-600 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            )}
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
              <input 
                type="password" 
                value={authPin} 
                onChange={e => setAuthPin(e.target.value)} 
                placeholder="Access PIN" 
                className="w-full bg-white/5 border border-white/10 rounded-2xl pl-12 pr-4 py-3 placeholder:text-slate-600 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            {error && <p className="text-xs text-red-400 text-center">{error}</p>}
            <button disabled={authLoading} className="w-full bg-emerald-600 py-3 rounded-2xl font-bold text-sm shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2">
              {authLoading ? <Loader2 className="animate-spin" size={18} /> : (authMode === 'LOGIN' ? 'Access Terminal' : 'Register Identity')}
            </button>
          </form>
          <div className="text-center">
            <button onClick={() => setAuthMode(authMode === 'LOGIN' ? 'SIGNUP' : 'LOGIN')} className="text-xs text-emerald-500 font-bold uppercase tracking-widest hover:text-emerald-400">
              {authMode === 'LOGIN' ? 'Registration' : 'Login'}
            </button>
          </div>
        </motion.div>
        <button onClick={onBack} className="mt-8 text-slate-500 flex items-center gap-2 text-xs font-bold uppercase tracking-widest hover:text-slate-100">
          <ChevronLeft size={16} /> Back
        </button>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex flex-col h-screen bg-[#0f172a] text-white p-6 justify-center items-center">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm glass rounded-3xl p-8 space-y-6" >
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight mb-2">Initialize Profile</h1>
          </div>
          <form onSubmit={async (e) => {
            e.preventDefault();
            if (!user) return;
            setAuthLoading(true);
            try {
              const p: UserProfile = { uid: user.uid, secretId: authId, displayName: authDisplayName, createdAt: Timestamp.now() };
              await setDoc(doc(db, 'users', user.uid), p);
              setProfile(p);
            } finally { setAuthLoading(false); }
          }} className="space-y-4">
            <input 
              type="text" 
              value={authId} 
              onChange={e => setAuthId(e.target.value.replace(/\D/g, '').slice(0, 8))} 
              placeholder="8-Digit ID (DOB)" 
              className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3" 
            />
            <input 
              type="text" 
              value={authDisplayName} 
              onChange={e => setAuthDisplayName(e.target.value)} 
              placeholder="Secret Handle" 
              className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3" 
            />
            <button disabled={authLoading || authId.length !== 8} className="w-full bg-emerald-600 py-3 rounded-2xl font-bold">
              Confirm Identity
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  if (activeTab === 'CHAT' && activeChatId) {
    return <Chat chatId={activeChatId} onBack={() => { setActiveChatId(null); setActiveTab('CONTACTS'); }} />;
  }

  return (
    <div className="flex flex-col h-screen bg-[#0f172a] text-slate-100 overflow-hidden relative">
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-900/20 via-transparent to-sky-900/20 pointer-events-none"></div>

      {/* Header */}
      <div className="glass h-16 flex items-center px-4 gap-3 border-t-0 border-x-0 z-10">
        <button onClick={onBack} className="p-1 hover:bg-white/5 rounded-full transition-colors mr-1">
          <ChevronLeft size={24} className="text-emerald-500" />
        </button>
        <div className="flex-1">
          <h1 className="text-sm font-bold tracking-tight">Shadow Network</h1>
          <p className="text-[10px] text-emerald-500 flex items-center gap-1 uppercase tracking-widest font-bold">
            ID: {profile.secretId}
          </p>
        </div>
        <div className="relative">
          <button onClick={() => setActiveTab('REQUESTS')} className="p-2 hover:bg-white/5 rounded-full relative">
            <Bell size={20} className={requests.length > 0 ? "text-emerald-500" : "text-slate-500"} />
            {requests.length > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full animate-ping"></span>
            )}
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {activeTab === 'CONTACTS' ? (
          <>
            <div className="space-y-4">
              <div className="relative">
                <input 
                  value={searchId}
                  onChange={e => setSearchId(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  onKeyDown={e => e.key === 'Enter' && searchUser()}
                  placeholder="Enter 8-digit DOB/ID..."
                  className="w-full bg-white/5 border border-white/10 rounded-2xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
                />
                <button 
                  onClick={searchUser}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-emerald-500 hover:scale-110 transition-transform"
                >
                  <Search size={20} />
                </button>
              </div>

              <div className="space-y-3">
                <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 px-1">Results</h2>
                {searchResults.length === 0 ? (
                  <p className="text-center text-slate-600 text-sm py-8">Search for a unique ID to connect</p>
                ) : (
                  searchResults.map(u => (
                    <div key={u.uid} className="glass p-4 rounded-2xl flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-emerald-500 font-bold border border-white/5">
                          {u.displayName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-semibold">{u.displayName}</p>
                          <p className="text-[10px] text-slate-500 font-mono">ID: {u.secretId}</p>
                        </div>
                      </div>
                      <button 
                        onClick={() => sendRequest(u)}
                        className="p-2 bg-emerald-600/20 text-emerald-500 rounded-full hover:bg-emerald-600 hover:text-white transition-all shadow-lg"
                      >
                        <UserPlus size={18} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Active Connections */}
            <div className="space-y-3 pt-4">
               <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-500 px-1 border-b border-white/5 pb-2">Established Links</h2>
               {friends.length === 0 ? (
                 <p className="text-center text-slate-600 text-xs py-4 italic">No active connections. Search above to begin.</p>
               ) : (
                 friends.map(f => {
                   const isMeSender = f.fromUid === user?.uid;
                   const targetId = isMeSender ? f.toSecretId : f.fromSecretId;
                   return (
                     <div 
                       key={f.id} 
                       onClick={() => openChatWithFriend(f)}
                       className="glass p-4 rounded-xl flex items-center justify-between cursor-pointer active:bg-white/5 transition-colors border-l-2 border-l-emerald-500"
                     >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                             <MessageSquare size={20} />
                          </div>
                          <div>
                            <p className="text-sm font-semibold tracking-tight">Peer: {targetId}</p>
                            <p className="text-[10px] text-emerald-500/60 uppercase font-mono tracking-widest">Active Connection</p>
                          </div>
                        </div>
                        <ChevronLeft size={16} className="rotate-180 text-slate-600" />
                     </div>
                   );
                 })
               )}
            </div>
          </>
        ) : activeTab === 'REQUESTS' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold">Incoming Requests</h2>
              <button onClick={() => setActiveTab('CONTACTS')} className="text-xs text-emerald-500">Back</button>
            </div>
            {requests.length === 0 ? (
              <p className="text-center text-slate-600 text-sm py-12">No pending requests</p>
            ) : (
              requests.map(req => (
                <div key={req.id} className="glass p-4 rounded-2xl flex items-center justify-between animate-in fade-in slide-in-from-bottom-2">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-sky-500/10 flex items-center justify-center text-sky-400">
                      <UserIcon size={20} />
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500 font-mono">FROM ID: {req.fromSecretId}</p>
                      <p className="text-xs text-slate-400">Inbound connection request</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => acceptRequest(req)}
                      className="p-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 shadow-lg shadow-emerald-900/20"
                    >
                      <Check size={18} />
                    </button>
                    <button 
                      onClick={async () => await deleteDoc(doc(db, 'requests', req.id!))}
                      className="p-2 bg-white/5 text-slate-400 rounded-lg hover:bg-red-500/20 hover:text-red-500 transition-colors"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'SETTINGS' ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold">Terminal Settings</h2>
              <button onClick={() => setActiveTab('CONTACTS')} className="text-xs text-emerald-500">Back</button>
            </div>
            
            <div className="glass p-6 rounded-3xl space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-widest text-[#FF4444]">Change Device Unlock PIN</h3>
              <p className="text-[10px] text-slate-500 leading-relaxed italic">
                This updates the 4-digit code required to unlock this calculator on this device only. It does not change your account's access PIN.
              </p>
              
              <div className="space-y-3">
                <input 
                   type="text"
                   maxLength={4}
                   value={newPin}
                   onChange={e => setNewPin(e.target.value.replace(/\D/g, ''))}
                   placeholder="New 4-digit Device PIN"
                   className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500/50 font-mono"
                />
                <button 
                  onClick={() => {
                    if (newPin.length === 4) {
                      localStorage.setItem('calc_pin', newPin);
                      setPinChangeMsg('Device PIN updated');
                      setNewPin('');
                      setTimeout(() => setPinChangeMsg(''), 3000);
                    }
                  }}
                  className="w-full bg-[#FF4444] text-white py-3 rounded-2xl font-bold text-sm shadow-xl active:scale-95 transition-all"
                >
                  Update Local Code
                </button>
                {pinChangeMsg && <p className="text-center text-[10px] text-emerald-500 font-bold uppercase tracking-widest">{pinChangeMsg}</p>}
              </div>
            </div>

            <div className="glass p-6 rounded-3xl">
               <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">Device Identity</h3>
               <p className="text-[10px] text-slate-400 font-mono">UID: {user?.uid}</p>
               <p className="text-[10px] text-slate-400 font-mono">SECRET_KEY: {profile.secretId}</p>
            </div>

            <button 
              onClick={async () => {
                await signOut(auth);
                setProfile(null);
                onBack();
              }}
              className="w-full flex items-center justify-center gap-2 text-slate-400 text-xs font-bold bg-white/5 py-4 rounded-2xl hover:bg-white/10 transition-all uppercase tracking-widest"
            >
              <LogOut size={16} />
              Log Out
            </button>

            <button 
              onClick={handleDeleteAccount}
              className="w-full flex items-center justify-center gap-2 text-red-500 text-xs font-bold border border-red-500/20 py-4 rounded-2xl hover:bg-red-500/5 transition-all uppercase tracking-widest"
            >
              Delete This Account
            </button>

            <div className="pt-8 border-t border-white/5">
              <button 
                onClick={handleWipeAllData}
                disabled={wipeLoading}
                className="w-full py-4 rounded-2xl border-2 border-dashed border-red-500/30 text-red-500 text-[10px] uppercase font-black tracking-[3px] flex items-center justify-center gap-2 hover:bg-red-500/5 transition-all"
              >
                {wipeLoading ? <Loader2 className="animate-spin" size={14} /> : '☢️ WIPE ALL APP DATA ☢️'}
              </button>
              <p className="text-[9px] text-slate-600 text-center mt-2 font-mono">EMERGENCY FLUSH PROTOCOL</p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Tabs */}
      <div className="glass h-16 border-b-0 border-x-0 flex items-center justify-around px-2 z-10 shrink-0">
        <button 
          onClick={() => setActiveTab('CONTACTS')}
          className={`flex-1 flex flex-col items-center gap-1 transition-all ${activeTab === 'CONTACTS' ? 'text-emerald-500' : 'text-slate-500'}`}
        >
          <UserIcon size={22} />
          <span className="text-[9px] uppercase font-bold tracking-widest">System</span>
        </button>
        <button 
          onClick={() => setActiveTab('REQUESTS')}
          className={`flex-1 flex flex-col items-center gap-1 transition-all ${activeTab === 'REQUESTS' ? 'text-emerald-500' : 'text-slate-500'}`}
        >
          <Bell size={22} />
          <span className="text-[9px] uppercase font-bold tracking-widest">Alerts</span>
        </button>
        <button 
          onClick={() => setActiveTab('SETTINGS')}
          className={`flex-1 flex flex-col items-center gap-1 transition-all ${activeTab === 'SETTINGS' ? 'text-emerald-500' : 'text-slate-500'}`}
        >
          <motion.div whileTap={{ rotate: 90 }}>
            <X size={22} className="rotate-45" />
          </motion.div>
          <span className="text-[9px] uppercase font-bold tracking-widest">Config</span>
        </button>
      </div>
    </div>
  );
};
