// ============================================================
// FIREBASE CONFIG — paste your own project's keys here.
// Get these from: Firebase Console → Project settings → General
// → "Your apps" → Web app → SDK setup and configuration.
// ============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import {
  getFirestore
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import {
  getAuth,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";

const firebaseConfig = {
     apiKey: "AIzaSyDYT64cOMnhn0eHGOFWyoo7-SoK9Z8JIiY",
     authDomain: "attendance-pds-iowa.firebaseapp.com",
     projectId: "attendance-pds-iowa",
     storageBucket: "attendance-pds-iowa.firebasestorage.app",
     messagingSenderId: "543511254890",
     appId: "1:543511254890:web:19f02e536dad202e7a7713"
   };

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// Sign in anonymously so Firestore security rules can require
// request.auth != null without you having to build a login screen.
export const authReady = signInAnonymously(auth).catch((err) => {
  console.error("Anonymous sign-in failed:", err);
});
