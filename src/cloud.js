// Firebase Auth (Google Sign-In) + Firestore Cloud Save & Shared Global Leaderboard.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore, doc, getDoc, setDoc, collection, query, orderBy, limit, getDocs, serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { DEFAULT_PLATE, getBikeSpecs, getRiderStats } from './config.js';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const OperationType = {
  CREATE: 'create', UPDATE: 'update', DELETE: 'delete',
  LIST: 'list', GET: 'get', WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo: u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function normalizeHostForAuth() {
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') {
    u.hostname = 'localhost';
    window.location.replace(u.toString());
    return true;
  }
  return false;
}

export function subscribeAuth(cb) {
  return onAuthStateChanged(auth, cb);
}

export async function signInGoogle() {
  if (normalizeHostForAuth()) return null;
  const provider = new GoogleAuthProvider();
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

export async function signOutGoogle() {
  await signOut(auth);
}

export async function loadCloudSave(uid) {
  const path = `rider_saves/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'rider_saves', uid));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCloudProgress(user, save) {
  if (!user) return;
  const uid = user.uid;
  const stats = getRiderStats(save);
  const sp = getBikeSpecs(save);
  const savePath = `rider_saves/${uid}`;
  const lbPath = `leaderboard/${uid}`;

  const savePayload = {
    uid,
    day: Math.max(1, Math.floor(save.day || 1)),
    cash: Math.max(0, Number(save.cash || 0)),
    fuel: Math.max(0, Number(save.fuel || 0)),
    rating: Math.max(0, Number(save.rating || 0)),
    ratingN: Math.max(0, Math.floor(save.ratingN || 0)),
    best: Math.max(0, Number(save.best || 0)),
    bike: String(save.bike || 'kapchai110').slice(0, 32),
    ownedBikes: Array.isArray(save.ownedBikes) && save.ownedBikes.length ? save.ownedBikes.slice(0, 10) : ['kapchai110'],
    upgrades: save.upgrades || { kapchai110: { fuel: 0, speed: 0, handling: 0 } },
    plate: String(save.plate || DEFAULT_PLATE).slice(0, 12),
    ownedPlates: Array.isArray(save.ownedPlates) && save.ownedPlates.length ? save.ownedPlates.slice(0, 100) : [DEFAULT_PLATE],
    totalDeliveries: stats.deliveries,
    totalKm: Math.max(0, Number((save.totalKm || 0).toFixed(2))),
    totalEarned: Math.max(0, Number(stats.earned.toFixed(2))),
    updatedAt: serverTimestamp(),
  };

  const lbPayload = {
    uid,
    displayName: String(user.displayName || 'Melaka Rider').trim().slice(0, 60) || 'Melaka Rider',
    photoURL: String(user.photoURL || '').slice(0, 1024),
    title: stats.title.id,
    score: stats.score,
    deliveries: stats.deliveries,
    rating: stats.ratingAvg,
    bestCash: Number(stats.bestCash.toFixed(2)),
    bikeName: String(sp.name).slice(0, 40),
    plate: savePayload.plate,
    day: savePayload.day,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'rider_saves', uid), savePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, savePath);
  }

  try {
    await setDoc(doc(db, 'leaderboard', uid), lbPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, lbPath);
  }
}

export async function fetchLeaderboard(maxRows = 25) {
  const path = 'leaderboard';
  try {
    const q = query(collection(db, 'leaderboard'), orderBy('score', 'desc'), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
