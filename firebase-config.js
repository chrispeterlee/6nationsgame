// Firebase Configuration
// Replace these values with your Firebase project credentials
const firebaseConfig = {
    apiKey: "AIzaSyA_-XOWSAbGQV6SKGpppPUCCgdN8TfzRUM",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    databaseURL: "https://nations-predictions-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "nations-predictions",
    storageBucket: "nations-predictions.appspot.com",
    messagingSenderId: "963077035791",
    appId: "1:963077035791:web:1690667ef16d213aaa507a"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Get references to Firebase services
const auth = firebase.auth();
const database = firebase.database();

// Admin email - change this to your email address
const ADMIN_EMAIL = "chrispeterlee@gmail.com";
