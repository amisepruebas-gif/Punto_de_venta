import { initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  CACHE_SIZE_UNLIMITED,
  type Firestore,
} from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { getFunctions, type Functions } from "firebase/functions";

export const firebaseConfig = {
  apiKey: "AIzaSyD3pRnsJrWA0jek25ygtUnt48z-BCWwkTs",
  authDomain: "amisetienda-c7eab.firebaseapp.com",
  databaseURL: "https://amisetienda-c7eab.firebaseio.com",
  projectId: "amisetienda-c7eab",
  storageBucket: "amisetienda-c7eab.appspot.com",
  messagingSenderId: "201997907687",
  appId: "1:201997907687:web:8cd1664bb9a917cf959442",
  measurementId: "G-DE8Q9PZYKM",
};

export const app: FirebaseApp = initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db: Firestore = initializeFirestore(app, {
  // FIX D1: sin esto Firestore rechaza docs con fields undefined (p.ej. un
  // artículo sin imagenUrl explícito). Con la flag, se ignoran al escribir.
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({
    cacheSizeBytes: CACHE_SIZE_UNLIMITED,
    tabManager: persistentMultipleTabManager(),
  }),
});
export const storage: FirebaseStorage = getStorage(app);
/** Para mostrar un archivo público por su ruta (ver `urlFotoCatalogo`). */
export const STORAGE_URL = `https://firebasestorage.googleapis.com/v0/b/${firebaseConfig.storageBucket}/o/`;
export const functions: Functions = getFunctions(app);
