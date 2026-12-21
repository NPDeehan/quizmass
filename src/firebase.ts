import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import { getDatabase } from "firebase/database";
import { useEffect, useState } from "react";

// This config is public by design: it identifies the project, it does not
// grant access. Access is controlled by database.rules.json.
const firebaseConfig = {
  apiKey: "AIzaSyAl-ighAraM0rSokkQGdtA7QQt6IfdLVbM",
  authDomain: "quizmass-13135.firebaseapp.com",
  databaseURL: "https://quizmass-13135-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "quizmass-13135",
  storageBucket: "quizmass-13135.firebasestorage.app",
  messagingSenderId: "624530289897",
  appId: "1:624530289897:web:c7263448c74040481a2c78",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);

/**
 * Signs the browser in anonymously (once; Firebase remembers the identity
 * across refreshes) and returns the user. Each browser = one stable uid,
 * which we use as the player id and the host id.
 */
export function useAnonUser(): { user: User | null; error: string | null } {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      if (u) {
        setUser(u);
      } else {
        signInAnonymously(auth).catch((e) => setError(String(e?.message ?? e)));
      }
    });
  }, []);

  return { user, error };
}
