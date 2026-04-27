/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { Calculator } from './components/Calculator';
import { SecretStore } from './components/SecretStore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from './lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { UserProfile } from './types';
import { AnimatePresence, motion } from 'motion/react';

export default function App() {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupStep, setSetupStep] = useState<'PIN' | 'ID' | 'READY' | null>(null);

  useEffect(() => {
    // Set default PIN if none exists
    if (!localStorage.getItem('calc_pin')) {
      localStorage.setItem('calc_pin', '0150');
    }
    
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const docSnap = await getDoc(doc(db, 'users', u.uid));
        if (docSnap.exists()) {
          setProfile(docSnap.data() as UserProfile);
          setSetupStep('READY');
        } else {
          setSetupStep('ID');
        }
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Check for PIN in localStorage
  useEffect(() => {
    const storedPin = localStorage.getItem('calc_pin');
    if (!storedPin) {
      setSetupStep('PIN');
    }
  }, []);

  if (loading) return null;

  return (
    <div className="h-screen w-full bg-[#0f172a] overflow-hidden">
      <AnimatePresence mode="wait">
        {!isUnlocked ? (
          <motion.div
            key="calculator"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.3 }}
            className="h-full w-full"
          >
            <Calculator 
              onUnlock={() => setIsUnlocked(true)} 
              setupMode={setupStep === 'PIN'}
              onPinSet={() => setSetupStep(user ? (profile ? 'READY' : 'ID') : 'ID')}
            />
          </motion.div>
        ) : (
          <motion.div
            key="secret-store"
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
            transition={{ duration: 0.4, type: "spring", damping: 25, stiffness: 200 }}
            className="h-full w-full"
          >
            <SecretStore 
              user={user} 
              profile={profile} 
              setProfile={setProfile}
              onBack={() => setIsUnlocked(false)} 
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
