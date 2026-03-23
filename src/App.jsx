import React, { useState, useMemo, useEffect } from 'react';
import { 
  DollarSign, TrendingUp, TrendingDown, Plus, Trash2, 
  Calculator, Calendar, Tag, FileText, Settings, 
  User, Clock, Users 
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, signInAnonymously, onAuthStateChanged, 
  GoogleAuthProvider, signInWithPopup, signOut 
} from 'firebase/auth';
import { 
  getFirestore, collection, onSnapshot, addDoc, 
  deleteDoc, doc, setDoc, query, orderBy 
} from 'firebase/firestore';

// ==========================================
// 1. YOUR FIREBASE CONFIG
// Paste your actual config from the Firebase Console here!
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyD7psGwZhlHEM7uEqGCqYhrp_WjCnWHK9g",
  authDomain: "js-tutoting-tax-dashboard.firebaseapp.com",
  projectId: "js-tutoting-tax-dashboard",
  storageBucket: "js-tutoting-tax-dashboard.firebasestorage.app",
  messagingSenderId: "297921466480",
  appId: "1:297921466480:web:af9cdc98165df560f264b5"
};

// Initialize Firebase once
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export default function App() {
  // --- Tailwind CSS Loader ---
  useEffect(() => {
    if (!document.getElementById('tailwind-cdn')) {
      const script = document.createElement('script');
      script.id = 'tailwind-cdn';
      script.src = 'https://cdn.tailwindcss.com';
      document.head.appendChild(script);
    }
  }, []);

  // --- State ---
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [guestMode, setGuestMode] = useState(false);
  
  const [customCategories, setCustomCategories] = useState({ income: [], expense: [] });
  const [taxRate, setTaxRate] = useState(0.33);

  // Form State
  const [type, setType] = useState('income');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Private Tutoring');
  const [description, setDescription] = useState('');
  const [clientName, setClientName] = useState('');
  const [quantity, setQuantity] = useState(1);

  const defaultCategories = {
    income: ['Private Tutoring', 'Group Tutoring', 'Material Fee', 'Other Income'],
    expense: ['Stationery', 'Travel/Mileage', 'Software/Subscriptions', 'Home Office/Internet', 'Other Expense']
  };

  const categories = {
    income: [...new Set([...defaultCategories.income, ...(customCategories?.income || [])])],
    expense: [...new Set([...defaultCategories.expense, ...(customCategories?.expense || [])])]
  };

  // --- Auth Effect ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // --- Data Fetching ---
  useEffect(() => {
    if (!user) return;

    // Listen to Transactions
    const txRef = collection(db, 'users', user.uid, 'transactions');
    const q = query(txRef, orderBy('date', 'desc'));
    
    const unsubTx = onSnapshot(q, (snapshot) => {
      setTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // Listen to Settings
    const settingsRef = doc(db, 'users', user.uid, 'settings', 'profile');
    const unsubSettings = onSnapshot(settingsRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data.categories) setCustomCategories(data.categories);
        if (data.taxRate) setTaxRate(data.taxRate);
      }
    });

    return () => { unsubTx(); unsubSettings(); };
  }, [user]);

  // --- Handlers ---
  const handleGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) { console.error(err); }
  };

  const handleGuestSignIn = async () => {
    try {
      await signInAnonymously(auth);
      setGuestMode(true);
    } catch (err) { console.error(err); }
  };

  const handleAddTransaction = async (e) => {
    e.preventDefault();
    if (!user || !amount) return;

    try {
      await addDoc(collection(db, 'users', user.uid, 'transactions'), {
        type, date, category, description,
        amount: parseFloat(amount),
        clientName: type === 'income' ? clientName : null,
        createdAt: new Date().toISOString()
      });
      setAmount(''); setDescription(''); setClientName('');
      setActiveTab('dashboard');
    } catch (err) { console.error(err); }
  };

  const handleDelete = async (id) => {
    await deleteDoc(doc(db, 'users', user.uid, 'transactions', id));
  };

  // --- Pricing Logic ---
  useEffect(() => {
    if (type === 'income') {
      if (category === 'Private Tutoring') setAmount((quantity * 100).toString());
      if (category === 'Group Tutoring') setAmount((quantity * 75).toString());
    }
  }, [category, quantity, type]);

  // --- Calculations ---
  const totals = useMemo(() => {
    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + t.amount, 0);
    const expenses = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0);
    const netProfit = income - expenses;
    return { income, expenses, netProfit, tax: netProfit > 0 ? netProfit * taxRate : 0 };
  }, [transactions, taxRate]);

  if (isLoading) return <div className="flex h-screen items-center justify-center text-slate-500">Loading...</div>;

  // LOGIN SCREEN (Only show if not logged in AND not in guest mode)
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-100 p-8 text-center">
          <Calculator className="h-12 w-12 text-[#71676f] mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-800">JS Tutoring Tax</h1>
          <p className="text-slate-500 mt-2 mb-8">Keep track of your NZ secondary income</p>
          
          <button onClick={handleGoogleSignIn} className="w-full mb-3 flex items-center justify-center gap-3 bg-white border border-slate-300 px-4 py-3 rounded-lg font-medium hover:bg-slate-50 transition-all">
            Sign in with Google
          </button>
          
          <button onClick={handleGuestSignIn} className="text-slate-400 hover:text-slate-600 text-sm font-medium">
            Continue as Guest (Local only)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12 font-sans">
      <header className="bg-[#71676f] text-white p-6 shadow-lg">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <h1 className="text-xl font-bold flex items-center gap-2"><Calculator /> JS Tutoring</h1>
          <div className="flex gap-4">
            <button onClick={() => setActiveTab('dashboard')} className="hover:underline">Dashboard</button>
            <button onClick={() => setActiveTab('add')} className="hover:underline">Add Entry</button>
            <button onClick={() => auth.signOut()} className="bg-black/20 px-3 py-1 rounded text-sm">Sign Out</button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 mt-6">
        {activeTab === 'dashboard' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-6 rounded-xl shadow-sm border-l-4 border-emerald-500">
                <p className="text-sm text-slate-500">Income</p>
                <p className="text-2xl font-bold">${totals.income.toFixed(2)}</p>
              </div>
              <div className="bg-white p-6 rounded-xl shadow-sm border-l-4 border-rose-500">
                <p className="text-sm text-slate-500">Expenses</p>
                <p className="text-2xl font-bold">${totals.expenses.toFixed(2)}</p>
              </div>
              <div className="bg-white p-6 rounded-xl shadow-sm border-l-4 border-amber-500">
                <p className="text-sm text-slate-500">Est. Tax ({(taxRate*100).toFixed(0)}%)</p>
                <p className="text-2xl font-bold">${totals.tax.toFixed(2)}</p>
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 text-sm">
                  <tr>
                    <th className="p-4">Date</th>
                    <th className="p-4">Category</th>
                    <th className="p-4">Description</th>
                    <th className="p-4 text-right">Amount</th>
                    <th className="p-4"></th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map(t => (
                    <tr key={t.id} className="border-t hover:bg-slate-50">
                      <td className="p-4 text-sm">{t.date}</td>
                      <td className="p-4"><span className={`text-xs px-2 py-1 rounded ${t.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{t.category}</span></td>
                      <td className="p-4 text-sm font-medium">{t.description}</td>
                      <td className={`p-4 text-right font-bold ${t.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {t.type === 'income' ? '+' : '-'}${t.amount.toFixed(2)}
                      </td>
                      <td className="p-4 text-right">
                        <button onClick={() => handleDelete(t.id)} className="text-slate-300 hover:text-rose-500"><Trash2 size={16}/></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="max-w-xl mx-auto bg-white p-8 rounded-xl shadow-sm border">
            <h2 className="text-xl font-bold mb-6">New Transaction</h2>
            <form onSubmit={handleAddTransaction} className="space-y-4">
              <div className="flex gap-2 p-1 bg-slate-100 rounded-lg">
                <button type="button" onClick={() => setType('income')} className={`flex-1 py-2 rounded-md ${type === 'income' ? 'bg-white shadow text-emerald-600' : 'text-slate-500'}`}>Income</button>
                <button type="button" onClick={() => setType('expense')} className={`flex-1 py-2 rounded-md ${type === 'expense' ? 'bg-white shadow text-rose-600' : 'text-slate-500'}`}>Expense</button>
              </div>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full border p-2 rounded" />
              <select value={category} onChange={e => setCategory(e.target.value)} className="w-full border p-2 rounded">
                {categories[type].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              {type === 'income' && (
                <div className="grid grid-cols-2 gap-4">
                  <input placeholder="Client Name" value={clientName} onChange={e => setClientName(e.target.value)} className="border p-2 rounded" />
                  <input type="number" placeholder="Hours/Qty" value={quantity} onChange={e => setQuantity(e.target.value)} className="border p-2 rounded" />
                </div>
              )}
              <input placeholder="Description" value={description} onChange={e => setDescription(e.target.value)} className="w-full border p-2 rounded" required />
              <input type="number" step="0.01" placeholder="Amount" value={amount} onChange={e => setAmount(e.target.value)} className="w-full border p-2 rounded font-bold text-lg" required />
              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setActiveTab('dashboard')} className="flex-1 border p-2 rounded">Cancel</button>
                <button type="submit" className="flex-1 bg-[#71676f] text-white p-2 rounded font-bold">Save Entry</button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}