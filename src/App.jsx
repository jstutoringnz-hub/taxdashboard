import React, { useState, useMemo, useEffect } from 'react';
import { 
  DollarSign, 
  TrendingUp, 
  TrendingDown, 
  Plus, 
  Trash2, 
  Calculator,
  Calendar,
  Tag,
  FileText,
  Settings,
  User,
  Clock,
  Users
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, collection, onSnapshot, addDoc, deleteDoc, doc, setDoc } from 'firebase/firestore';

// ==========================================
// FIREBASE CONFIG (Updated with your specific keys!)
// ==========================================
const manualConfig = {
  apiKey: "AIzaSyD7psGwZhlHEM7uEqGCqYhrp_WjCnWHK9g",
  authDomain: "js-tutoting-tax-dashboard.firebaseapp.com",
  projectId: "js-tutoting-tax-dashboard",
  storageBucket: "js-tutoting-tax-dashboard.firebasestorage.app",
  messagingSenderId: "297921466480",
  appId: "1:297921466480:web:af9cdc98165df560f264b5"
};
// ==========================================

// Auto-detect if we are in the Canvas preview environment, otherwise use the manual config
const envConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
const firebaseConfig = (envConfig && envConfig.apiKey) ? envConfig : manualConfig;

let app, auth, db;
try {
  // Only initialize if an API key is present (prevents the invalid-api-key crash)
  if (firebaseConfig && firebaseConfig.apiKey) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  }
} catch (error) {
  console.error("Firebase initialization error:", error);
}

// Ensure the App ID is a single, valid segment for Firestore paths by replacing slashes
const rawAppId = typeof __app_id !== 'undefined' ? String(__app_id) : 'js-tutoring-app';
const appId = rawAppId.replace(/[^a-zA-Z0-9-]/g, '-');

export default function App() {
  // --- Auto-Load Tailwind CSS for StackBlitz ---
  useEffect(() => {
    if (!document.getElementById('tailwind-cdn')) {
      const script = document.createElement('script');
      script.id = 'tailwind-cdn';
      script.src = 'https://cdn.tailwindcss.com';
      document.head.appendChild(script);
    }
  }, []);

  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  
  const [guestMode, setGuestMode] = useState(false);
  const [authError, setAuthError] = useState('');
  
  // Custom Settings State
  const [customCategories, setCustomCategories] = useState({ income: [], expense: [] });
  const [taxRate, setTaxRate] = useState(0.33);

  // Default Categories
  const defaultCategories = {
    income: ['Private Tutoring', 'Group Tutoring', 'Material Fee', 'Other Income'],
    expense: ['Stationery', 'Travel/Mileage', 'Software/Subscriptions', 'Home Office/Internet', 'Other Expense']
  };

  const categories = {
    income: [...new Set([...defaultCategories.income, ...(customCategories?.income || [])])],
    expense: [...new Set([...defaultCategories.expense, ...(customCategories?.expense || [])])]
  };

  // Form State
  const [type, setType] = useState('income');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Private Tutoring');
  const [description, setDescription] = useState('');
  const [clientName, setClientName] = useState('');
  const [quantity, setQuantity] = useState(1);

  // Settings Form State
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryType, setNewCategoryType] = useState('income');

  // --- Firebase Authentication ---
  useEffect(() => {
    if (!auth) {
      setIsLoading(false);
      return;
    }

    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Auth Error:", error);
      }
    };
    initAuth();
    
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) setIsLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // --- Firebase Data Fetching ---
  useEffect(() => {
    if (!user || !db) return;

    let unsubTx = () => {};
    let unsubSettings = () => {};

    try {
      // Listen to Transactions
      const txRef = collection(db, 'artifacts', appId, 'users', user.uid, 'transactions');
      unsubTx = onSnapshot(txRef, (snapshot) => {
        const txData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setTransactions(txData.sort((a, b) => new Date(b.date) - new Date(a.date)));
        setIsLoading(false);
      }, (error) => {
        console.error("Error fetching transactions:", error);
        setIsLoading(false);
      });

      // Listen to Settings/Profile
      const settingsRef = doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile');
      unsubSettings = onSnapshot(settingsRef, (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (data.categories) {
            setCustomCategories({
              income: data.categories.income || [],
              expense: data.categories.expense || []
            });
          }
          if (data.taxRate) setTaxRate(data.taxRate);
        }
      }, (error) => console.error("Error fetching settings:", error));
    } catch (err) {
      console.error("Firestore setup error:", err);
      setIsLoading(false);
    }

    return () => {
      unsubTx();
      unsubSettings();
    };
  }, [user]);

  // --- Auth Handlers ---
  const handleGoogleSignIn = async () => {
    if (!auth) return;
    setAuthError('');
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
      setGuestMode(false);
    } catch (error) {
      console.error("Google Sign-In Error:", error);
      setAuthError(error.message || "An error occurred during sign in.");
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      window.location.reload();
    } catch (error) {
      console.error("Sign Out Error:", error);
    }
  };

  // --- Smart Pricing Logic ---
  useEffect(() => {
    if (type === 'income') {
      if (category === 'Private Tutoring') {
        setAmount((quantity * 100).toString());
      } else if (category === 'Group Tutoring') {
        setAmount((quantity * 75).toString());
      }
    }
  }, [category, quantity, type]);

  // --- Handlers ---
  const handleAddTransaction = async (e) => {
    e.preventDefault();
    if (!user || !db || !amount || !description) return;

    try {
      const txRef = collection(db, 'artifacts', appId, 'users', user.uid, 'transactions');
      await addDoc(txRef, {
        type,
        date,
        amount: parseFloat(amount),
        category,
        description,
        clientName: type === 'income' ? clientName : null,
        createdAt: new Date().toISOString()
      });
      
      setAmount('');
      setDescription('');
      setClientName('');
      setQuantity(1);
      setActiveTab('dashboard');
    } catch (error) {
      console.error("Error adding transaction:", error);
    }
  };

  const handleDelete = async (id) => {
    if (!user || !db) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'transactions', id));
    } catch (error) {
      console.error("Error deleting transaction:", error);
    }
  };

  const handleUpdateTaxRate = async (newRate) => {
    if (!user || !db) return;
    setTaxRate(newRate);
    try {
      await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile'), {
        taxRate: newRate,
        categories: customCategories
      }, { merge: true });
    } catch (error) {
      console.error("Error updating tax rate:", error);
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!user || !db || !newCategoryName.trim()) return;

    const updatedCategories = {
      ...customCategories,
      [newCategoryType]: [...(customCategories[newCategoryType] || []), newCategoryName.trim()]
    };

    try {
      await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile'), {
        categories: updatedCategories,
        taxRate
      }, { merge: true });
      setNewCategoryName('');
    } catch (error) {
      console.error("Error adding category:", error);
    }
  };

  const handleDeleteCategory = async (type, categoryToRemove) => {
    if (!user || !db) return;
    const updatedCategories = {
      ...customCategories,
      [type]: (customCategories[type] || []).filter(c => c !== categoryToRemove)
    };

    try {
      await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'settings', 'profile'), {
        categories: updatedCategories,
        taxRate
      }, { merge: true });
    } catch (error) {
      console.error("Error deleting category:", error);
    }
  };

  // --- Calculations ---
  const totals = useMemo(() => {
    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
    const expenses = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
    const netProfit = income - expenses;
    const estimatedTax = netProfit > 0 ? netProfit * taxRate : 0;

    return { income, expenses, netProfit, estimatedTax };
  }, [transactions, taxRate]);

  const formatNZD = (value) => {
    return new Intl.NumberFormat('en-NZ', { style: 'currency', currency: 'NZD' }).format(value);
  };

  // Safe Guard against Missing Config
  if (!app || !auth || !db) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-white rounded-xl shadow-sm border border-rose-200 overflow-hidden text-center p-8">
          <div className="w-16 h-16 bg-rose-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Calculator className="h-8 w-8 text-rose-600" />
          </div>
          <h2 className="text-xl font-bold text-slate-800 mb-2">Firebase Config Missing</h2>
          <p className="text-slate-600 text-sm mb-6">
            To run this application, please copy the <code>firebaseConfig</code> block from your Google Firebase console and paste it over the <code>manualConfig</code> placeholder near the top of the code (around line 20).
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#71676f]"></div>
      </div>
    );
  }

  // LOGIN SCREEN
  if (user && user.isAnonymous && !guestMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-100">
          <div className="bg-[#71676f] p-8 text-center">
            <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm">
              <Calculator className="h-8 w-8 text-[#71676f]" />
            </div>
            <h1 className="text-2xl font-bold text-black">JS Tutoring</h1>
            <p className="text-black/70 mt-2 text-sm">Secure, cloud-synced expense tracking</p>
          </div>
          <div className="p-8 space-y-6">
            <div className="text-center">
              <h2 className="text-lg font-semibold text-slate-800">Sign in to sync your devices</h2>
              <p className="text-slate-500 text-sm mt-2">
                Create an account to securely save your tax data and access it from both your laptop and phone.
              </p>
            </div>
            
            {authError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-600 text-sm rounded-md text-center">
                {authError}
              </div>
            )}

            <button 
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-3 bg-white border border-slate-300 text-slate-700 px-4 py-3 rounded-lg font-medium hover:bg-slate-50 transition-colors shadow-sm"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              Sign in with Google
            </button>

            <div className="relative flex items-center py-2">
              <div className="flex-grow border-t border-slate-200"></div>
              <span className="flex-shrink-0 mx-4 text-slate-400 text-sm">or</span>
              <div className="flex-grow border-t border-slate-200"></div>
            </div>

            <button 
              onClick={() => setGuestMode(true)}
              className="w-full text-slate-500 hover:text-slate-800 text-sm font-medium transition-colors"
            >
              Continue offline as Guest
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 pb-12">
      {/* Header */}
      <header className="bg-[#71676f] text-black shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-6 flex flex-col sm:flex-row justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Calculator className="h-6 w-6" />
              JS Tutoring
            </h1>
            <p className="text-black/70 text-sm mt-1">Cloud-synced & Ready for IR3</p>
          </div>
          <div className="mt-4 sm:mt-0 flex gap-2 overflow-x-auto pb-2 sm:pb-0 w-full sm:w-auto justify-start">
            <button 
              onClick={() => setActiveTab('dashboard')}
              className={`px-4 py-2 rounded-md font-medium transition-colors whitespace-nowrap ${activeTab === 'dashboard' ? 'bg-black/20' : 'hover:bg-black/10'}`}
            >
              Dashboard
            </button>
            <button 
              onClick={() => {
                setActiveTab('add');
                setType('income');
                setCategory('Private Tutoring');
              }}
              className={`px-4 py-2 rounded-md font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${activeTab === 'add' ? 'bg-black/20' : 'hover:bg-black/10'}`}
            >
              <Plus className="h-4 w-4" /> Add Entry
            </button>
            <button 
              onClick={() => setActiveTab('settings')}
              className={`px-4 py-2 rounded-md font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${activeTab === 'settings' ? 'bg-black/20' : 'hover:bg-black/10'}`}
            >
              <Settings className="h-4 w-4" /> Settings
            </button>
            
            {/* User Profile / Logout Button */}
            {!user?.isAnonymous ? (
              <button 
                onClick={handleSignOut}
                className="ml-auto sm:ml-2 px-4 py-2 rounded-md font-medium bg-black text-white hover:bg-gray-800 transition-colors whitespace-nowrap border border-black/50"
                title="Sign out of your account"
              >
                Sign Out
              </button>
            ) : (
              <button 
                onClick={handleGoogleSignIn}
                className="ml-auto sm:ml-2 px-4 py-2 rounded-md font-medium bg-white text-[#71676f] hover:bg-gray-100 transition-colors whitespace-nowrap flex items-center gap-2 shadow-sm"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        {/* DASHBOARD TAB */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-100 border-l-4 border-l-emerald-500">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-slate-500 font-medium">Total Income</p>
                    <h3 className="text-2xl font-bold text-slate-800 mt-1">{formatNZD(totals.income)}</h3>
                  </div>
                  <div className="p-2 bg-emerald-100 rounded-lg text-emerald-600">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-100 border-l-4 border-l-rose-500">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-slate-500 font-medium">Claimable Expenses</p>
                    <h3 className="text-2xl font-bold text-slate-800 mt-1">{formatNZD(totals.expenses)}</h3>
                  </div>
                  <div className="p-2 bg-rose-100 rounded-lg text-rose-600">
                    <TrendingDown className="h-5 w-5" />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-100 border-l-4 border-l-blue-500">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-sm text-slate-500 font-medium">Net Profit</p>
                    <h3 className="text-2xl font-bold text-slate-800 mt-1">{formatNZD(totals.netProfit)}</h3>
                  </div>
                  <div className="p-2 bg-blue-100 rounded-lg text-blue-600">
                    <DollarSign className="h-5 w-5" />
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm p-6 border border-slate-100 border-l-4 border-l-amber-500 relative overflow-hidden">
                <div className="flex justify-between items-start relative z-10">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm text-slate-500 font-medium">Est. Tax Return</p>
                      <span className="text-xs bg-amber-50 border-amber-200 text-amber-800 rounded px-1.5 py-0.5 border font-medium">
                        {(taxRate * 100).toFixed(1)}% Rate
                      </span>
                    </div>
                    <h3 className="text-2xl font-bold text-slate-800 mt-1">{formatNZD(totals.estimatedTax)}</h3>
                    <p className="text-xs text-amber-600 mt-1">Set aside for IRD</p>
                  </div>
                  <div className="p-2 bg-amber-100 rounded-lg text-amber-600">
                    <Calculator className="h-5 w-5" />
                  </div>
                </div>
              </div>
            </div>

            {/* Transactions List */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
                <h2 className="text-lg font-semibold text-slate-800">Recent Transactions</h2>
              </div>
              
              {transactions.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  <FileText className="h-12 w-12 mx-auto text-slate-300 mb-3" />
                  <p>No transactions yet.</p>
                  <p className="text-sm">Click "Add Entry" to start tracking your tutoring finances.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-white border-b border-slate-100 text-sm text-slate-500">
                        <th className="p-4 font-medium">Date</th>
                        <th className="p-4 font-medium">Description & Client</th>
                        <th className="p-4 font-medium">Category</th>
                        <th className="p-4 font-medium text-right">Amount</th>
                        <th className="p-4 font-medium text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((t) => (
                        <tr key={t.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                          <td className="p-4 text-sm text-slate-600 whitespace-nowrap">
                            {new Date(t.date).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </td>
                          <td className="p-4">
                            <p className="text-sm font-medium text-slate-800">{t.description}</p>
                            {t.clientName && (
                              <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                                <User className="h-3 w-3" /> {t.clientName}
                              </p>
                            )}
                          </td>
                          <td className="p-4">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium
                              ${t.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}
                            `}>
                              {t.category}
                            </span>
                          </td>
                          <td className={`p-4 text-right font-medium whitespace-nowrap ${t.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {t.type === 'income' ? '+' : '-'}{formatNZD(t.amount)}
                          </td>
                          <td className="p-4 text-center">
                            <button 
                              onClick={() => handleDelete(t.id)}
                              className="text-slate-400 hover:text-rose-500 transition-colors p-1"
                              title="Delete entry"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ADD TRANSACTION TAB */}
        {activeTab === 'add' && (
          <div className="max-w-2xl mx-auto bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-lg font-semibold text-slate-800">Add New Entry</h2>
            </div>
            
            <form onSubmit={handleAddTransaction} className="p-6 space-y-6">
              
              {/* Type Toggle */}
              <div className="flex p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setType('income');
                    setCategory(categories.income[0] || 'Private Tutoring');
                  }}
                  className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${type === 'income' ? 'bg-white shadow-sm text-emerald-600' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Income (Money In)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType('expense');
                    setCategory(categories.expense[0]);
                  }}
                  className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${type === 'expense' ? 'bg-white shadow-sm text-rose-600' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Expense (Money Out)
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Date */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-slate-400" /> Date
                  </label>
                  <input 
                    type="date" 
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#71676f] focus:border-[#71676f]"
                  />
                </div>

                {/* Category */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <Tag className="h-4 w-4 text-slate-400" /> Category
                  </label>
                  <select 
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#71676f] focus:border-[#71676f]"
                  >
                    {categories[type].map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Dynamic Income Fields */}
              {type === 'income' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-emerald-50 p-4 rounded-lg border border-emerald-100">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                      <User className="h-4 w-4 text-slate-400" /> Client / Student Name
                    </label>
                    <input 
                      type="text" 
                      placeholder="e.g., Sarah Jenkins"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>

                  {category === 'Private Tutoring' && (
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                        <Clock className="h-4 w-4 text-slate-400" /> Hours ($100/hr)
                      </label>
                      <input 
                        type="number" 
                        min="0.5" step="0.5"
                        value={quantity}
                        onChange={(e) => setQuantity(parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                    </div>
                  )}

                  {category === 'Group Tutoring' && (
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                        <Users className="h-4 w-4 text-slate-400" /> Students ($75/student)
                      </label>
                      <input 
                        type="number" 
                        min="1" step="1"
                        value={quantity}
                        onChange={(e) => setQuantity(parseInt(e.target.value) || 0)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Description */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-slate-400" /> Description / Notes
                  </label>
                  <input 
                    type="text" 
                    required
                    placeholder={type === 'income' ? "e.g., Year 11 Science - Term 1 Week 3" : "e.g., Printer ink and paper"}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#71676f] focus:border-[#71676f]"
                  />
                </div>

                {/* Amount */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-slate-400" /> Total Amount (NZD)
                  </label>
                  <input 
                    type="number" 
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#71676f] focus:border-[#71676f] font-semibold"
                  />
                  {(category === 'Private Tutoring' || category === 'Group Tutoring') && (
                    <p className="text-xs text-slate-500 italic">Auto-calculated based on your rate, but you can override it.</p>
                  )}
                </div>
              </div>

              <div className="pt-4 flex gap-3">
                <button 
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors font-medium"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="flex-1 px-4 py-2 bg-[#71676f] text-black hover:brightness-90 shadow-sm rounded-md transition-all font-medium flex justify-center items-center gap-2"
                >
                  <Plus className="h-4 w-4" /> Save Entry
                </button>
              </div>
            </form>
          </div>
        )}

        {/* SETTINGS TAB */}
        {activeTab === 'settings' && (
          <div className="max-w-3xl mx-auto space-y-6">
            
            {/* Tax Settings */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
                <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                  <Calculator className="h-5 w-5 text-[#71676f]" /> Tax Profile
                </h2>
              </div>
              <div className="p-6">
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Secondary Tax Rate Selection
                </label>
                <p className="text-sm text-slate-500 mb-4">
                  Select the tax rate that applies to your secondary income to accurately estimate your end-of-year tax bill.
                </p>
                <select 
                  value={taxRate} 
                  onChange={(e) => handleUpdateTaxRate(parseFloat(e.target.value))}
                  className="w-full max-w-xs px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#71676f] focus:border-[#71676f]"
                >
                  <option value={0.105}>10.5% (Income up to $14,000)</option>
                  <option value={0.175}>17.5% ($14,001 to $48,000)</option>
                  <option value={0.30}>30% ($48,001 to $70,000)</option>
                  <option value={0.33}>33% ($70,001 to $180,000)</option>
                  <option value={0.39}>39% ($180,001 and over)</option>
                </select>
              </div>
            </div>

            {/* Custom Categories */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
                <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                  <Tag className="h-5 w-5 text-[#71676f]" /> Manage Categories
                </h2>
              </div>
              <div className="p-6">
                
                {/* Add Category Form */}
                <form onSubmit={handleAddCategory} className="flex gap-3 mb-8 bg-slate-50 p-4 rounded-lg border border-slate-200">
                  <select
                    value={newCategoryType}
                    onChange={(e) => setNewCategoryType(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#71676f] bg-white"
                  >
                    <option value="income">Income</option>
                    <option value="expense">Expense</option>
                  </select>
                  <input
                    type="text"
                    placeholder="New category name..."
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#71676f]"
                  />
                  <button 
                    type="submit"
                    className="px-4 py-2 bg-[#71676f] text-black hover:brightness-90 shadow-sm rounded-md transition-all font-medium whitespace-nowrap"
                  >
                    Add
                  </button>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Income Categories */}
                  <div>
                    <h3 className="font-medium text-emerald-700 mb-3 border-b border-emerald-100 pb-2 flex items-center gap-2">
                      <TrendingUp className="h-4 w-4" /> Income Categories
                    </h3>
                    <ul className="space-y-2">
                      {categories.income.map(cat => (
                        <li key={cat} className="flex justify-between items-center p-2 rounded-md hover:bg-slate-50 group border border-transparent hover:border-slate-200">
                          <span className="text-sm text-slate-700">{cat}</span>
                          {customCategories.income.includes(cat) ? (
                            <button 
                              onClick={() => handleDeleteCategory('income', cat)}
                              className="text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                              title="Delete custom category"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded">Default</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Expense Categories */}
                  <div>
                    <h3 className="font-medium text-rose-700 mb-3 border-b border-rose-100 pb-2 flex items-center gap-2">
                      <TrendingDown className="h-4 w-4" /> Expense Categories
                    </h3>
                    <ul className="space-y-2">
                      {categories.expense.map(cat => (
                        <li key={cat} className="flex justify-between items-center p-2 rounded-md hover:bg-slate-50 group border border-transparent hover:border-slate-200">
                          <span className="text-sm text-slate-700">{cat}</span>
                          {customCategories.expense.includes(cat) ? (
                            <button 
                              onClick={() => handleDeleteCategory('expense', cat)}
                              className="text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-all"
                              title="Delete custom category"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded">Default</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}