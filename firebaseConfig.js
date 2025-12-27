
import { getApp, getApps, initializeApp } from "firebase/app";
import { getFirestore, initializeFirestore, persistentLocalCache } from "firebase/firestore";

const firebaseConfig = {
  // သင်၏ API Keys များ...
  apiKey: "AIzaSyA0TqKRAZLMC61CD0hpEAuv32tjZ2pOLrM",
  authDomain: "tunfamilybudget.firebaseapp.com",
  projectId: "tunfamilybudget",
  storageBucket: "tunfamilybudget.firebasestorage.app",
  messagingSenderId: "355354805378",
  appId: "1:355354805378:web:8d7ba296f1e8f27450a09b"
};

// ၁။ App ရှိပြီးသားလား အရင်စစ်ပါ (Error မတက်အောင်)
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// ၂။ Firestore ကို တစ်ကြိမ်သာ Initialize လုပ်ရန်
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache()
  });
  console.log("Firestore initialized with offline cache");
} catch (e) {
  // အကယ်၍ ရှိပြီးသားဆိုရင် လက်ရှိ instance ကိုပဲ ပြန်ယူပါ
  db = getFirestore(app);
}

export { db };
