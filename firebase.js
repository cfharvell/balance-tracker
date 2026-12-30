import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { 
    getAuth, 
    GoogleAuthProvider 
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import { 
    getFirestore 
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBMF8ASb7HCgHhOJ4gsI4eqlFyvYvzSTQ4",
    authDomain: "balance-tracker-6710e.firebaseapp.com",
    projectId: "balance-tracker-6710e",
    storageBucket: "balance-tracker-6710e.firebasestorage.app",
    messagingSenderId: "916985472814",
    appId: "1:916985472814:web:99741a717974c0287fbcbf"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);
