/* global importScripts, firebase, self */
// Firebase Web Push service worker. Replace placeholders with your own Firebase
// Web app configuration before deploying a web build. Never put a Midtrans key here.
importScripts('https://www.gstatic.com/firebasejs/10.13.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.13.0/firebase-messaging-compat.js');

const firebaseConfig = {
  apiKey: 'REPLACE_WITH_FIREBASE_WEB_API_KEY',
  authDomain: 'REPLACE_WITH_PROJECT.firebaseapp.com',
  projectId: 'REPLACE_WITH_PROJECT_ID',
  storageBucket: 'REPLACE_WITH_PROJECT.firebasestorage.app',
  messagingSenderId: 'REPLACE_WITH_SENDER_ID',
  appId: 'REPLACE_WITH_WEB_APP_ID',
};

if (firebaseConfig.apiKey.startsWith('REPLACE_')) {
  console.warn('[FCM] Firebase Web config belum diisi. Background web push belum aktif.');
} else {
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();
  messaging.onBackgroundMessage((payload) => {
    const notificationTitle = payload.notification?.title || payload.data?.title || 'Notifikasi Praktikum';
    const notificationOptions = {
      body: payload.notification?.body || payload.data?.body || 'Pembaruan baru terkait sesi praktikum Anda.',
      icon: '/assets/images/icon.png',
      data: payload.data,
    };
    self.registration.showNotification(notificationTitle, notificationOptions);
  });
}
