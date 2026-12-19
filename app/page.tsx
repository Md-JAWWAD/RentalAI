"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  Search, Mic, Home, Building2, Heart, CalendarDays, ShieldCheck, Menu,
  MapPin, BedDouble, Bath, Ruler, Star, ArrowRight, Plus, Check, X,
  Video, SlidersHorizontal, Bell, Wallet, FileText, Users, AlertTriangle,
  CheckCircle2, Clock, Eye, ChevronDown, Sparkles, Phone, Mail, Send,
  CircleDollarSign, ClipboardList, BadgeCheck, LayoutDashboard, Trash2
} from "lucide-react";
import {
  User, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, updateProfile
} from "firebase/auth";
import {
  addDoc, arrayRemove, arrayUnion, collection, doc, getDoc,
  onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, limit
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";

type Property = {
  id: number; title: string; area: string; city: string; neighborhood: string;
  rent: number; beds: number; baths: number; size: number; type: string;
  quality: string; facilities: string[]; image: string; video: string;
  owner: string; ownerId?: string; ownerRating: number; verified: boolean; available: boolean;
  description: string; match?: number; matchReasons?: string[];
  landlordCompatibility?: number; landlordReasons?: string[];
  riskLevel?: "low" | "medium" | "high"; riskFlags?: string[]; riskSummary?: string;
  moderationStatus?: "pending" | "approved" | "rejected"; moderationReason?: string; reviewedBy?: string;
};
type Booking = { id: number; propertyId: number; status: string; date: string; feeStatus: string; ownerId?: string; tenantId?: string; meetingId?: string };
type Listing = Property & { pending?: boolean };

const initialProperties: Property[] = [
  { id: 1, title: "Bright family apartment", area: "DHA Phase 6", city: "Karachi", neighborhood: "DHA Phase 6", rent: 85000, beds: 2, baths: 2, size: 120, type: "Apartment", quality: "Luxury", facilities: ["Gas", "Water", "Backup power", "Parking"], image: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1200", video: "https://www.youtube.com/embed/ScMzIvxBSi4", owner: "Ayesha Khan", ownerRating: 4.8, verified: true, available: true, description: "Well-maintained family apartment with natural light, secure building access and nearby shops." },
  { id: 2, title: "Modern portion near park", area: "Gulshan-e-Iqbal", city: "Karachi", neighborhood: "Gulshan-e-Iqbal", rent: 60000, beds: 2, baths: 2, size: 120, type: "Portion", quality: "Standard", facilities: ["Gas", "Water", "Parking"], image: "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?w=1200", video: "https://www.youtube.com/embed/ScMzIvxBSi4", owner: "Omar Siddiqui", ownerRating: 4.5, verified: true, available: true, description: "Practical layout in a family neighbourhood, close to parks, schools and public transport." },
  { id: 3, title: "Spacious upper floor", area: "North Nazimabad", city: "Karachi", neighborhood: "North Nazimabad", rent: 52000, beds: 3, baths: 2, size: 160, type: "Portion", quality: "Standard", facilities: ["Water", "Parking", "Backup power"], image: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=1200", video: "https://www.youtube.com/embed/ScMzIvxBSi4", owner: "Bilal Ahmed", ownerRating: 4.2, verified: false, available: true, description: "Spacious upper-floor home with separate entrance and a flexible living area." },
  { id: 4, title: "Premium compact apartment", area: "Clifton Block 2", city: "Karachi", neighborhood: "Clifton", rent: 110000, beds: 2, baths: 2, size: 125, type: "Apartment", quality: "Luxury", facilities: ["Gas", "Water", "Backup power", "Parking", "Lift"], image: "https://images.unsplash.com/photo-1600607687644-c7171b42498f?w=1200", video: "https://www.youtube.com/embed/ScMzIvxBSi4", owner: "Sara Malik", ownerRating: 4.9, verified: true, available: true, description: "Premium apartment with building amenities, lift access and convenient access to main roads." },
  { id: 5, title: "Quiet independent house", area: "Scheme 33", city: "Karachi", neighborhood: "Scheme 33", rent: 70000, beds: 3, baths: 3, size: 200, type: "House", quality: "Standard", facilities: ["Gas", "Water", "Parking"], image: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200", video: "https://www.youtube.com/embed/ScMzIvxBSi4", owner: "Hassan Raza", ownerRating: 4.6, verified: true, available: true, description: "Independent home with family sitting space and a small outdoor area." },
  { id: 6, title: "Renovated city apartment", area: "PECHS Block 2", city: "Karachi", neighborhood: "PECHS", rent: 48000, beds: 1, baths: 1, size: 75, type: "Apartment", quality: "Standard", facilities: ["Water", "Lift"], image: "https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?w=1200", video: "https://www.youtube.com/embed/ScMzIvxBSi4", owner: "Nadia Sheikh", ownerRating: 4.7, verified: true, available: true, description: "Recently renovated apartment suitable for a small household or working professional." }
];

const money = (n: number) => "PKR " + Number(n || 0).toLocaleString("en-PK");
const navItems = [
  { id: "home", label: "Home", icon: Home },
  { id: "search", label: "Find a home", icon: Search },
  { id: "landlord", label: "Landlord", icon: Building2 },
  { id: "tenant", label: "My rentals", icon: CalendarDays },
  { id: "admin", label: "Admin", icon: ShieldCheck }
];

export default function Page() {
  const [screen, setScreen] = useState("home");
  const [properties, setProperties] = useState<Property[]>([]);
  const [selected, setSelected] = useState<Property | null>(null);
  const [saved, setSaved] = useState<number[]>([]);
  const [queryText, setQueryText] = useState("");
  const [location, setLocation] = useState("");
  const [maxRent, setMaxRent] = useState("120000");
  const [beds, setBeds] = useState("Any");
  const [type, setType] = useState("Any");
  const [sort, setSort] = useState("match");
  const [voiceStatus, setVoiceStatus] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSummary, setAiSummary] = useState("");
  const [aiFacilities, setAiFacilities] = useState<string[]>([]);
  const [aiMinRent, setAiMinRent] = useState(0);
  const [aiBathrooms, setAiBathrooms] = useState(0);
  const [aiMinSize, setAiMinSize] = useState(0);
  const [aiMaxSize, setAiMaxSize] = useState(0);
  const [aiCity, setAiCity] = useState("");
  const [aiKeywords, setAiKeywords] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [meetingMessages, setMeetingMessages] = useState<any[]>([]);
  const [messageDrafts, setMessageDrafts] = useState<Record<string,string>>({});
  const [complaints, setComplaints] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [recommendationsBusy, setRecommendationsBusy] = useState(false);
  const [recommendationsMessage, setRecommendationsMessage] = useState("");
  const [newListing, setNewListing] = useState({ title: "", area: "", rent: "", beds: "2", baths: "2", size: "120", type: "Apartment", facilities: "", description: "" });
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [screeningBusy, setScreeningBusy] = useState(false);
  const [priceAnalysisBusy, setPriceAnalysisBusy] = useState(false);
  const [priceAnalysis, setPriceAnalysis] = useState<any>(null);
  const [listingScreen, setListingScreen] = useState<{riskLevel:string;summary:string;flags:string[];duplicate:boolean;priceOutlier:boolean;qualityScore:number;qualityIssues:string[]}|null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [review, setReview] = useState("");
  const [rating, setRating] = useState("5");
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authRole, setAuthRole] = useState<"tenant" | "landlord">("tenant");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => onAuthStateChanged(auth, async (user) => {
    setCurrentUser(user);
    if (!user) { setProfile(null); setLoading(false); return; }
    try {
      const profileRef = doc(db, "users", user.uid);
      let profileSnap = await getDoc(profileRef);
      if (!profileSnap.exists()) {
        const fallback = { uid: user.uid, name: user.displayName || "RentalAI User", email: user.email || "", role: "tenant", savedPropertyIds: [], createdAt: serverTimestamp() };
        await setDoc(profileRef, fallback);
        profileSnap = await getDoc(profileRef);
      }
      setProfile(profileSnap.data());
    } catch (e: any) { setAuthError(e.message || "Could not load user profile."); }
    setLoading(false);
  }), []);

  useEffect(() => {
    if (!currentUser || !profile) return;
    const uid = currentUser.uid;
    const unsubs: (() => void)[] = [];
    unsubs.push(onSnapshot(query(collection(db, "properties"), limit(200)), async snap => {
      if (snap.empty) {
        // Seed the demo listings once so the first login has something to explore.
        for (const p of initialProperties) {
          await setDoc(doc(db, "properties", String(p.id)), { ...p, ownerId: uid, createdAt: serverTimestamp() });
        }
        return;
      }
      setProperties(snap.docs.map(d => ({ ...d.data(), id: Number(d.id) || d.data().id, ownerId: d.data().ownerId } as Property)));
    }, err => flashError(err.message)));
    unsubs.push(onSnapshot(doc(db, "users", uid), snap => {
      const data = snap.data();
      setSaved((data?.savedPropertyIds || []).map((x: any) => Number(x)));
      if (data) setProfile(data);
    }, err => flashError(err.message)));
    unsubs.push(onSnapshot(query(collection(db, "bookings"), where("tenantId", "==", uid), limit(100)), snap => {
      setBookings(prev => mergeById(prev, snap.docs.map(d => ({ ...d.data(), id: Number(d.id) } as Booking))));
    }, err => flashError(err.message)));
    unsubs.push(onSnapshot(query(collection(db, "bookings"), where("ownerId", "==", uid), limit(100)), snap => {
      setBookings(prev => mergeById(prev, snap.docs.map(d => ({ ...d.data(), id: Number(d.id) } as Booking))));
    }, err => flashError(err.message)));
    unsubs.push(onSnapshot(query(collection(db, "meetings"), where("tenantId", "==", uid), limit(100)), snap => {
      setMeetings(prev => mergeById(prev, snap.docs.map(d => ({ ...d.data(), id: Number(d.id), property: d.data().propertyTitle, tenant: d.data().tenantName, date: d.data().scheduledAt, status: titleCase(d.data().status) }))));
    }, err => flashError(err.message)));
    unsubs.push(onSnapshot(query(collection(db, "meetings"), where("ownerId", "==", uid), limit(100)), snap => {
      setMeetings(prev => mergeById(prev, snap.docs.map(d => ({ ...d.data(), id: Number(d.id), property: d.data().propertyTitle, tenant: d.data().tenantName, date: d.data().scheduledAt, status: titleCase(d.data().status) }))));
    }, err => flashError(err.message)));
    const applyMessages = (snap:any) => setMeetingMessages(prev => mergeById(prev, snap.docs.map((d:any)=>({ ...d.data(), id:d.id }))));
    unsubs.push(onSnapshot(query(collection(db, "meetingMessages"), where("tenantId", "==", uid), limit(100)), applyMessages, err => flashError(err.message)));
    unsubs.push(onSnapshot(query(collection(db, "meetingMessages"), where("ownerId", "==", uid), limit(100)), applyMessages, err => flashError(err.message)));
    unsubs.push(onSnapshot(
  query(collection(db, "users", uid, "notifications"), limit(100)),
  snap => {
    console.log("NOTIFICATIONS RECEIVED:", snap.size);
    console.log("NOTIFICATION DATA:", snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    })));

    setNotifications(snap.docs.map(d => ({
      ...d.data(),
      id: d.id
    })));
  },
  err => {
    console.error("NOTIFICATION LISTENER ERROR:", err);
    flashError(err.message);
  }
));
    if (profile.role === "admin") {
      unsubs.push(onSnapshot(query(collection(db, "complaints"), limit(200)), snap => setComplaints(snap.docs.map(d => ({ ...d.data(), id: Number(d.id) || d.id }))), err => flashError(err.message)));
      unsubs.push(onSnapshot(query(collection(db, "payments"), limit(200)), snap => setTransactions(snap.docs.map(d => ({ ...d.data(), id: d.id, user: d.data().tenantEmail || "Tenant", status: titleCase(d.data().status) }))), err => flashError(err.message)));
    } else {
      unsubs.push(onSnapshot(query(collection(db, "payments"), where("tenantId", "==", uid), limit(100)), snap => setTransactions(snap.docs.map(d => ({ ...d.data(), id: d.id, user: currentUser.email || "You", status: titleCase(d.data().status) }))), err => flashError(err.message)));
    }
    return () => unsubs.forEach(fn => fn());
  // profile role and uid define the listeners; profile updates include saved IDs too.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid, profile?.role]);

  function flashError(message: string) { setNotice(message); }
  const flash = (msg: string) => { setNotice(msg); setTimeout(() => setNotice(""), 3200); };
  const goSearch = (text?: string) => { if (text !== undefined) setQueryText(text); setScreen("search"); };
  const filtered = useMemo(() => {
    let list = properties.filter(p => p.available);
    const q = queryText.toLowerCase();
    if (q) list = list.filter(p => `${p.title} ${p.area} ${p.neighborhood} ${p.type} ${(p.facilities || []).join(" ")}`.toLowerCase().includes(q));
    if (location) list = list.filter(p => p.area.toLowerCase().includes(location.toLowerCase()) || p.neighborhood.toLowerCase().includes(location.toLowerCase()));
    if (aiCity) list = list.filter(p => !aiCity || p.city.toLowerCase().includes(aiCity.toLowerCase()));
    if (aiMinRent > 0) list = list.filter(p => p.rent >= aiMinRent);
    list = list.filter(p => p.rent <= Number(maxRent || 999999999));
    if (beds !== "Any") list = list.filter(p => p.beds >= Number(beds));
    if (aiBathrooms > 0) list = list.filter(p => p.baths >= aiBathrooms);
    if (aiMinSize > 0) list = list.filter(p => p.size >= aiMinSize);
    if (aiMaxSize > 0) list = list.filter(p => p.size <= aiMaxSize);
    if (type !== "Any") list = list.filter(p => p.type === type);
    // Requested facilities contribute to the match score instead of excluding partial matches.
    list = list.map(p => {
      let score = 0;
      const reasons: string[] = [];
      const budgetMax = Number(maxRent || 999999999);
      if (p.rent <= budgetMax && (!aiMinRent || p.rent >= aiMinRent)) { score += 30; reasons.push("Within your budget"); }
      if (location && (p.area.toLowerCase().includes(location.toLowerCase()) || p.neighborhood.toLowerCase().includes(location.toLowerCase()))) { score += 25; reasons.push("Matches your preferred area"); }
      else if (!location) score += 25;
      if (beds !== "Any" && p.beds === Number(beds)) { score += 15; reasons.push("Exact bedroom match"); }
      else if (beds !== "Any" && p.beds > Number(beds)) { score += 12; reasons.push("Meets your bedroom requirement"); }
      else if (beds === "Any") score += 15;
      if (aiBathrooms > 0 && p.baths >= aiBathrooms) reasons.push("Meets bathroom requirement");
      if ((aiMinSize > 0 || aiMaxSize > 0) && p.size >= (aiMinSize || 0) && (!aiMaxSize || p.size <= aiMaxSize)) reasons.push("Within requested property size");
      if (type !== "Any" && p.type === type) { score += 10; reasons.push("Preferred property type"); }
      else if (type === "Any") score += 10;
      const matchedFacilities = aiFacilities.filter(f => (p.facilities || []).some(x => x.toLowerCase().includes(f.toLowerCase())));
      if (aiFacilities.length) { score += 15 * matchedFacilities.length / aiFacilities.length; if (matchedFacilities.length) reasons.push("Has " + matchedFacilities.join(", ")); }
      else score += 15;
      if (p.verified) { score += 3; reasons.push("Verified listing"); }
      if ((p.ownerRating || 0) >= 4.5) { score += 2; reasons.push("Highly rated landlord"); }
      const searchableText = (p.title + " " + p.description + " " + p.area + " " + (p.facilities || []).join(" ")).toLowerCase();
      const keywordMatches = aiKeywords.filter(k => searchableText.includes(k.toLowerCase()));
      if (keywordMatches.length) { score = Math.min(100, score + Math.min(5, keywordMatches.length)); reasons.push("Matches: " + keywordMatches.slice(0, 2).join(", ")); }
      const propertyMatch = Math.max(1, Math.min(100, Math.round(score)));
      // Landlord compatibility currently uses only stored rating and verification data.
      // Responsiveness and booking history are intentionally excluded until reliable history is collected.
      const ratingValue = Math.max(0, Math.min(5, Number(p.ownerRating) || 0));
      const landlordTrust = Math.round((ratingValue / 5) * 80 + (p.verified ? 20 : 0));
      const landlordCompatibility = Math.round(propertyMatch * 0.65 + landlordTrust * 0.35);
      const landlordReasons: string[] = [];
      if (p.verified) landlordReasons.push("Landlord/listing marked verified");
      if (ratingValue > 0) landlordReasons.push("Existing landlord rating: " + ratingValue.toFixed(1) + "/5");
      if (!p.verified) landlordReasons.push("Verification is still pending");
      return { ...p, match: propertyMatch, matchReasons: reasons.slice(0, 3), landlordCompatibility, landlordReasons: landlordReasons.slice(0, 2) };
    });
    if (sort === "rent-low") list.sort((a,b) => a.rent-b.rent);
    else if (sort === "rent-high") list.sort((a,b) => b.rent-a.rent);
    else list.sort((a,b) => (b.match || 0)-(a.match || 0));
    return list;
  }, [properties, queryText, location, maxRent, beds, type, sort, aiFacilities, aiMinRent, aiBathrooms, aiMinSize, aiMaxSize, aiCity, aiKeywords]);



  const toggleSave = async (id: number) => {
    if (!currentUser) return;
    const exists = saved.includes(id);
    setSaved(prev => exists ? prev.filter(x => x !== id) : [...prev, id]);
    try { await updateDoc(doc(db, "users", currentUser.uid), { savedPropertyIds: exists ? arrayRemove(id) : arrayUnion(id) }); }
    catch (e: any) { flash("Could not update saved properties: " + e.message); }
  };

  const runAiSearch = async (spokenOrTyped?: string) => {
    const searchText = (spokenOrTyped ?? queryText).trim();
    if (!currentUser) { flash("Please sign in to use AI search."); return; }
    if (!searchText) { flash("Describe the home you are looking for first."); return; }
    setAiBusy(true);
    setAiSummary("");
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/ai-search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query: searchText }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI search failed.");
      const f = data.filters;
      setQueryText("");
      setLocation(f.area || "");
      setAiCity(f.city || "");
      setAiMinRent(Number(f.minRent) || 0);
      setAiBathrooms(Number(f.bathrooms) || 0);
      setAiMinSize(Number(f.minSize) || 0);
      setAiMaxSize(Number(f.maxSize) || 0);
      setAiKeywords(Array.isArray(f.keywords) ? f.keywords : []);
      setMaxRent(f.maxRent ? String(f.maxRent) : "200000");
      setBeds(f.bedrooms ? String(f.bedrooms) : "Any");
      setType(f.propertyType || "Any");
      setAiFacilities(Array.isArray(f.facilities) ? f.facilities : []);
      setAiSummary(`AI understood: ${[f.city, f.area, f.bedrooms ? f.bedrooms + "+ bedrooms" : "", f.bathrooms ? f.bathrooms + "+ bathrooms" : "", f.minRent ? "from " + money(f.minRent) : "", f.maxRent ? "up to " + money(f.maxRent) : "", f.minSize ? f.minSize + "+ sq yd" : "", f.maxSize ? "up to " + f.maxSize + " sq yd" : "", f.propertyType, ...(f.facilities || [])].filter(Boolean).join(" • ") || "general rental preferences"}`);
      setVoiceStatus("AI search filters applied. Results are ranked using listing data.");
      setScreen("search");
    } catch (error: any) {
      flash(error.message || "Could not run AI search.");
    } finally {
      setAiBusy(false);
    }
  };

  const analyzeRentalPrice = async (property: Property) => {
    if (!currentUser) { flash("Please sign in to analyze rental prices."); return; }
    setPriceAnalysisBusy(true);
    setPriceAnalysis(null);
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/ai-price-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ propertyId: String(property.id) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Rental price analysis failed.");
      setPriceAnalysis(data);
    } catch (error: any) {
      flash(error.message || "Could not analyze this rental price.");
    } finally {
      setPriceAnalysisBusy(false);
    }
  };

  const startVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) { setVoiceStatus("Voice search is not supported in this browser. Try Chrome or use text search."); return; }
    const recognition = new SpeechRecognition(); recognition.lang = "en-PK"; recognition.interimResults = false;
    recognition.onstart = () => setVoiceStatus("Listening… describe your rental requirements.");
    recognition.onresult = (event: any) => { const spoken = event.results[0][0].transcript; setQueryText(spoken); setVoiceStatus(`Heard: "${spoken}" • interpreting with AI…`); setScreen("search"); void runAiSearch(spoken); };
    recognition.onerror = () => setVoiceStatus("Voice input could not be captured. Please try again or type your search."); recognition.start();
  };

  const generateListingDescription = async () => {
    if (!currentUser) { flash("Please sign in first."); return; }
    if (!newListing.area.trim() || !Number(newListing.rent)) { flash("Enter area and monthly rent before generating a description."); return; }
    setDescriptionBusy(true);
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/ai-description", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: newListing.title, area: newListing.area, rent: Number(newListing.rent),
          beds: Number(newListing.beds), baths: Number(newListing.baths), size: Number(newListing.size),
          type: newListing.type, facilities: newListing.facilities.split(",").map(x => x.trim()).filter(Boolean)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not generate listing description.");
      setNewListing(prev => ({ ...prev, title: data.title || prev.title, description: data.description || prev.description }));
      flash("AI draft generated. Please review it before publishing.");
    } catch (error: any) {
      flash(error.message || "AI description generation failed.");
    } finally { setDescriptionBusy(false); }
  };

  const runListingScreen = async () => {
    if (!currentUser) { flash("Please sign in first."); return; }
    if (!newListing.area.trim() || !Number(newListing.rent)) { flash("Enter area and rent before screening."); return; }
    setScreeningBusy(true);
    try {
      const areaKey = newListing.area.trim().toLowerCase();
      const duplicate = properties.some(p => p.area.trim().toLowerCase() === areaKey && p.beds === Number(newListing.beds) && p.rent === Number(newListing.rent) && p.ownerId === currentUser.uid);
      const comparable = properties.filter(p => p.available && p.area.toLowerCase() === areaKey && p.type === newListing.type && p.beds === Number(newListing.beds)).map(p => p.rent).filter(n => n > 0).sort((a,b)=>a-b);
      const median = comparable.length ? comparable[Math.floor(comparable.length/2)] : 0;
      const priceOutlier = comparable.length >= 3 && (Number(newListing.rent) > median * 2 || Number(newListing.rent) < median * 0.5);
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/ai-listing-screen", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title:newListing.title, area:newListing.area, rent:Number(newListing.rent),
          beds:Number(newListing.beds), baths:Number(newListing.baths), size:Number(newListing.size),
          type:newListing.type, facilities:newListing.facilities.split(",").map(x=>x.trim()).filter(Boolean),
          description:newListing.description
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Listing screening failed.");
      const flags = [...(Array.isArray(data.flags)?data.flags:[])];
      if (duplicate) flags.unshift("Possible duplicate: same landlord, area, bedroom count and rent already exist.");
      if (priceOutlier) flags.unshift(`Rent is more than 2x or less than half the median of ${comparable.length} similar local listings.`);
      const riskLevel = duplicate || priceOutlier ? "medium" : data.riskLevel;
      setListingScreen({riskLevel,summary:data.summary || "Screening completed.",flags:flags.slice(0,5),duplicate,priceOutlier,qualityScore:Number(data.qualityScore) || 0,qualityIssues:Array.isArray(data.qualityIssues)?data.qualityIssues:[]});
      flash(flags.length ? "Screening found items for review. You can still publish." : "No obvious listing consistency issues detected.");
    } catch (error:any) {
      flash(error.message || "Could not screen this listing.");
    } finally { setScreeningBusy(false); }
  };

  const createListing = async (e: FormEvent) => {
    e.preventDefault(); if (!currentUser) return;
    const id = Date.now();
    const p: Property = { id, title: newListing.title || "New rental listing", area: newListing.area || "Karachi", city: "Karachi", neighborhood: newListing.area || "Karachi", rent: Number(newListing.rent) || 50000, beds: Number(newListing.beds), baths: Number(newListing.baths), size: Number(newListing.size), type: newListing.type, quality: "Standard", facilities: newListing.facilities.split(",").map(x => x.trim()).filter(Boolean), image: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1200", video: "https://www.youtube.com/embed/ScMzIvxBSi4", owner: currentUser.displayName || "RentalAI Landlord", ownerId: currentUser.uid, ownerRating: 5, verified: false, available: true, description: newListing.description || "Newly added demo listing.", ...(listingScreen ? {riskLevel:listingScreen.riskLevel as "low"|"medium"|"high",riskFlags:listingScreen.flags,riskSummary:listingScreen.summary} : {}) };
    try {
      // Save the listing first. A matching failure must never undo a successful publication.
      await setDoc(doc(db, "properties", String(id)), { ...p, createdAt: serverTimestamp() });
      setNewListing({ title: "", area: "", rent: "", beds: "2", baths: "2", size: "120", type: "Apartment", facilities: "", description: "" });
      setListingScreen(null);
      setShowAdd(false);

      try {
        const token = await currentUser.getIdToken();
        const matchResponse = await fetch("/api/property-match", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ propertyId: String(id) }),
        });
        const matchData = await matchResponse.json();
        if (!matchResponse.ok) {
          throw new Error(matchData.error || "Tenant matching could not be completed.");
        }
        flash(`Property published. Checked ${matchData.checked} requirements and created ${matchData.created} tenant notification(s).`);
      } catch (matchError: any) {
        console.error("Server-side property matching failed:", matchError);
        flash("Property published successfully, but tenant match alerts could not be generated. Check Firebase Admin configuration.");
      }
    } catch (err: any) {
      flash("Could not save property: " + err.message);
    }
  };

  const requestMeeting = async (p: Property) => {
    if (!currentUser) return;
    const id = Date.now(); const scheduledAt = new Date(Date.now() + 86400000).toISOString();
    try {
      await setDoc(doc(db, "meetings", String(id)), { id, propertyId: p.id, propertyTitle: p.title, tenantId: currentUser.uid, tenantName: profile?.name || currentUser.displayName || "Tenant", ownerId: p.ownerId || "", scheduledAt, status: "requested", createdAt: serverTimestamp() });
      await setDoc(doc(db, "bookings", String(id)), { id, propertyId: p.id, propertyTitle: p.title, tenantId: currentUser.uid, tenantEmail: currentUser.email || "", ownerId: p.ownerId || "", status: "Meeting requested", date: new Date(scheduledAt).toLocaleDateString(), feeStatus: "No real payment collected", meetingId: String(id), createdAt: serverTimestamp() });
      setSelected(null); setScreen("tenant"); flash("Meeting request saved to Firebase.");
    } catch (err: any) { flash("Could not create meeting: " + err.message); }
  };

  const sendMeetingMessage = async (meeting:any) => {
    if (!currentUser || !profile) return;
    const meetingId = String(meeting.id);
    const message = (messageDrafts[meetingId] || "").trim();
    if (!message) return;
    if (message.length > 1000) { flash("Messages must be 1,000 characters or fewer."); return; }
    try {
      await addDoc(collection(db, "meetingMessages"), {
        meetingId, tenantId: meeting.tenantId, ownerId: meeting.ownerId,
        senderId: currentUser.uid, senderName: profile.name || currentUser.displayName || "RentalAI user",
        text: message, createdAt: serverTimestamp()
      });
      setMessageDrafts(prev => ({...prev, [meetingId]:""}));
      flash("Message sent.");
    } catch (e:any) { flash("Could not send message: " + e.message); }
  };

  const updateMeeting = async (id: number, status: string) => {
    const normalized = status.toLowerCase();
    try {
      await updateDoc(doc(db, "meetings", String(id)), { status: normalized, updatedAt: serverTimestamp() });
      const booking = bookings.find(b => b.meetingId === String(id));
      if (booking) await updateDoc(doc(db, "bookings", String(booking.id)), { status: status, updatedAt: serverTimestamp() });
      flash("Meeting status updated.");
    } catch (e: any) { flash("Could not update meeting: " + e.message); }
  };
  const updateAvailability = async (id: number) => {
    const p = properties.find(x => x.id === id); if (!p) return;
    try { await updateDoc(doc(db, "properties", String(id)), { available: !p.available, updatedAt: serverTimestamp() }); }
    catch (e: any) { flash("Could not update availability: " + e.message); }
  };
  const updateComplaint = async (id: number, status: string) => {
    try { await updateDoc(doc(db, "complaints", String(id)), { status, updatedAt: serverTimestamp() }); }
    catch (e: any) { flash("Could not update complaint: " + e.message); }
  };

  const moderateProperty = async (id: number, decision: "approved" | "rejected", reason: string) => {
    if (!currentUser || profile?.role !== "admin") { flash("Administrator access is required."); return; }
    if (decision === "rejected" && !reason.trim()) { flash("Please enter a reason before rejecting this listing."); return; }
    try {
      await updateDoc(doc(db, "properties", String(id)), {
        verified: decision === "approved",
        moderationStatus: decision,
        moderationReason: reason.trim().slice(0, 500),
        reviewedBy: currentUser.uid,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setProperties(prev => prev.map(p => p.id === id ? { ...p, verified: decision === "approved", moderationStatus: decision, moderationReason: reason.trim(), reviewedBy: currentUser.uid } : p));
      flash(decision === "approved" ? "Listing approved and marked verified." : "Listing rejected and verification withheld.");
    } catch (e: any) { flash("Could not save moderation decision: " + e.message); }
  };

const updateTransaction = async (id: string) => {
  if (!currentUser) {
    flash("Please log in first.");
    return;
  }

  try {
    // 1. Verify the logged-in user's admin role
    const userRef = doc(db, "users", currentUser.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists() || userSnap.data().role !== "admin") {
      flash("Access denied. Admin account required.");
      return;
    }

    // 2. Retrieve the actual payment document
    const paymentRef = doc(db, "payments", id);
    const paymentSnap = await getDoc(paymentRef);

    if (!paymentSnap.exists()) {
      flash("Payment record not found.");
      return;
    }

    const payment = paymentSnap.data();

    // 3. Prevent duplicate refunds
    if (payment.status === "Refunded") {
      flash("This payment has already been refunded.");
      return;
    }

    if (!payment.tenantId || payment.amount == null) {
      flash("Payment information is incomplete.");
      return;
    }

    // 4. Prepare a new refund document
    const refundRef = doc(collection(db, "refunds"));

    // 5. Perform both database writes atomically
    const batch = writeBatch(db);

    batch.set(refundRef, {
      paymentId: id,
      tenantId: payment.tenantId,
      amount: payment.amount,
      reason: "Demo refund processed by admin",
      status: "completed",
      processedBy: currentUser.uid,
      createdAt: serverTimestamp()
    });

    batch.update(paymentRef, {
      status: "Refunded",
      updatedAt: serverTimestamp()
    });

    await batch.commit();

    flash("Refund successfully completed. No actual funds were transferred.");

  } catch (e: any) {
    console.error("Refund processing error:", e);
    flash("Could not process refund: " + e.message);
  }
};

  const saveRequirement = async () => {
    if (!currentUser) {
      flash("Please sign in before saving rental requirements.");
      return;
    }

    try {
      const requirementRef = await addDoc(collection(db, "requirements"), {
        tenantId: currentUser.uid,
        city: aiCity || "Karachi",
        area: location || queryText,
        minRent: aiMinRent || 0,
        maxRent: Number(maxRent) || 0,
        bedrooms: beds === "Any" ? 0 : Number(beds),
        bathrooms: aiBathrooms,
        minSize: aiMinSize,
        maxSize: aiMaxSize,
        propertyType: type === "Any" ? "" : type,
        facilities: aiFacilities,
        keyword: queryText || aiKeywords.join(" "),
        createdAt: serverTimestamp(),
      });

      // Search existing listings immediately after the requirement is safely saved.
      try {
        const token = await currentUser.getIdToken();
        const response = await fetch("/api/requirement-match", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ requirementId: requirementRef.id }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Existing property matching failed.");
        }
        flash(`Requirement saved. Checked ${data.checked} existing properties and created ${data.created} notification(s).`);
      } catch (matchError: any) {
        console.error("Existing property matching failed:", matchError);
        flash("Requirement saved, but existing property alerts could not be generated. Please try again later.");
      }
    } catch (e: any) {
      flash("Could not save requirement: " + e.message);
    }
  };
  const loadRecommendations = async () => {
    if (!currentUser) { flash("Please sign in to view personalized recommendations."); return; }
    setRecommendationsBusy(true);
    setRecommendationsMessage("");
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/ai-recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load recommendations.");
      setRecommendations(Array.isArray(data.recommendations) ? data.recommendations : []);
      setRecommendationsMessage(data.message || "");
    } catch (error: any) {
      flash(error.message || "Could not load personalized recommendations.");
    } finally {
      setRecommendationsBusy(false);
    }
  };

  const onPayment = async () => {
    if (!currentUser || !bookings.length) { flash("Create a meeting or booking before recording a demo payment."); return; }
    const booking = bookings[0];
    try { await addDoc(collection(db, "payments"), { bookingId: String(booking.id), tenantId: currentUser.uid, tenantEmail: currentUser.email || "", ownerId: booking.ownerId || "", amount: 2500, currency: "PKR", status: "created", providerReference: "DEMO-NOT-CHARGED", createdAt: serverTimestamp() }); flash("Demo payment record saved. No money was collected."); }
    catch (e: any) { flash("Could not save payment: " + e.message); }
  };
  const onReview = async () => {
    if (!review.trim()) { flash("Please enter review details."); return; }
    const booking = bookings[0]; const property = booking ? properties.find(p => p.id === booking.propertyId) : null;
    if (!property?.ownerId) { flash("A booking linked to a landlord is required before reviewing."); return; }
    try { await addDoc(collection(db, "reviews"), { reviewerId: currentUser?.uid, reviewerName: profile?.name || currentUser?.displayName || "Tenant", targetUserId: property.ownerId, propertyId: property.id, rating: Number(rating), comment: review.trim(), status: "pending_moderation", createdAt: serverTimestamp() }); setReview(""); flash("Review saved for demo moderation."); }
    catch (e: any) { flash("Could not submit review: " + e.message); }
  };
  const markNotificationRead = async (id: string) => {
    if (!currentUser) return;
    try { await updateDoc(doc(db, "users", currentUser.uid, "notifications", id), { read: true }); }
    catch (e: any) { flash("Could not update notification: " + e.message); }
  };
  const propertyById = (id: number) => properties.find(p => p.id === id);
  const savedProperties = properties.filter(p => saved.includes(p.id));
  const recommendedProperties = recommendations.map((recommendation: any) => {
    const property = properties.find(p => String(p.id) === String(recommendation.id));
    return property ? { ...property, ...recommendation } : null;
  }).filter(Boolean);

  const submitAuth = async (e: FormEvent) => {
    e.preventDefault(); setAuthError(""); setAuthBusy(true);
    try {
      if (authMode === "register") {
        const credential = await createUserWithEmailAndPassword(auth, authEmail.trim(), authPassword);
        await updateProfile(credential.user, { displayName: authName.trim() });
        await setDoc(doc(db, "users", credential.user.uid), { uid: credential.user.uid, name: authName.trim(), email: authEmail.trim().toLowerCase(), role: authRole, savedPropertyIds: [], createdAt: serverTimestamp() });
      } else { await signInWithEmailAndPassword(auth, authEmail.trim(), authPassword); }
    } catch (err: any) { setAuthError(firebaseAuthMessage(err.code, err.message)); }
    finally { setAuthBusy(false); }
  };

  if (loading) return <div className="auth-screen"><div className="auth-card"><div className="brand-mark"><Home size={22}/></div><h2>Loading RentalAI…</h2><p>Connecting to Firebase.</p></div></div>;
  if (!currentUser) return <div className="auth-screen"><form className="auth-card" onSubmit={submitAuth}>
    <div className="auth-brand"><div className="brand-mark"><Home size={22}/></div><div><b>Rental<span>AI</span></b><small>Rent with confidence</small></div></div>
    <div className="eyebrow">FIREBASE-POWERED RENTAL PLATFORM</div><h1>{authMode === "login" ? "Welcome back" : "Create your account"}</h1><p>{authMode === "login" ? "Sign in to access your RentalAI workspace." : "Join RentalAI as a tenant or landlord."}</p>
    {authMode === "register" && <><label>Full name<input required value={authName} onChange={e=>setAuthName(e.target.value)} placeholder="Your name"/></label><label>Account type<select value={authRole} onChange={e=>setAuthRole(e.target.value as any)}><option value="tenant">Tenant</option><option value="landlord">Landlord</option></select></label></>}
    <label>Email address<input required type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="you@example.com"/></label>
    <label>Password<input required type="password" minLength={6} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="At least 6 characters"/></label>
    {authError && <div className="auth-error">{authError}</div>}
    <button className="btn btn-primary full-btn" disabled={authBusy}>{authBusy ? "Please wait…" : authMode === "login" ? "Sign in" : "Create account"}</button>
    <button type="button" className="auth-switch" onClick={()=>{setAuthMode(authMode === "login" ? "register" : "login");setAuthError("");}}>{authMode === "login" ? "New to RentalAI? Create an account" : "Already registered? Sign in"}</button>
    <small className="auth-footnote">Demo only: payments are simulated. Do not enter sensitive identity or banking information.</small>
  </form></div>;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Home size={21}/></div><div><b>Rental<span>AI</span></b><small>Rent with confidence</small></div></div>
        <div className="side-label">WORKSPACE</div>
        <nav>{navItems.filter(item => (item.id !== "admin" || profile?.role === "admin") && (item.id !== "landlord" || profile?.role === "landlord" || profile?.role === "admin")).map(item => { const Icon = item.icon; return <button key={item.id} onClick={() => { setScreen(item.id); setSelected(null); }} className={`nav-link ${screen === item.id ? "active" : ""}`}><Icon size={18}/><span>{item.label}</span>{item.id === "tenant" && <i className="nav-count">{bookings.length}</i>}</button>; })}</nav>
        <div className="sidebar-bottom"><div className="demo-card"><Sparkles size={17}/><b>Firebase connected</b><p>Your listings and rental activity are saved in Firestore.</p></div><div className="profile-mini"><div className="avatar">{(profile?.name || "U").slice(0,2).toUpperCase()}</div><div><b>{profile?.name || currentUser.displayName || "RentalAI User"}</b><small>{profile?.role || "tenant"}</small></div><button className="icon-button" title="Sign out" onClick={()=>signOut(auth)}><ChevronDown size={15}/></button></div></div>
      </aside>
      <section className="main-area">
        <header className="topbar"><div className="mobile-brand"><div className="brand-mark"><Home size={18}/></div><b>Rental<span>AI</span></b></div><div className="breadcrumb">Workspace <span>/</span> {navItems.find(n => n.id === screen)?.label || (selected ? "Property details" : "Dashboard")}</div><div className="top-actions"><span className="demo-pill"><span/> Firebase demo</span><button
  className="icon-button notification-button"
  aria-label={`${notifications.filter((n: any) => !n.read).length} unread notifications`}
  onClick={() => setScreen("tenant")}
  style={{ position: "relative" }}
>
  <Bell size={18} />

  {notifications.filter((n: any) => !n.read).length > 0 && (
    <span className="notification-badge">
      {notifications.filter((n: any) => !n.read).length > 99
        ? "99+"
        : notifications.filter((n: any) => !n.read).length}
    </span>
  )}
</button><div className="avatar small">{(profile?.name || "U").slice(0,2).toUpperCase()}</div></div></header>
        <div className="content">
          {notice && <div className="toast"><CheckCircle2 size={17}/>{notice}<button onClick={() => setNotice("")}><X size={15}/></button></div>}
          {selected ? <PropertyDetail property={selected} saved={saved.includes(selected.id)} onSave={() => toggleSave(selected.id)} onBack={() => { setSelected(null); setPriceAnalysis(null); }} onMeeting={() => requestMeeting(selected)} onAnalyzePrice={() => analyzeRentalPrice(selected)} priceAnalysis={priceAnalysis} priceAnalysisBusy={priceAnalysisBusy} /> : screen === "home" ? <HomeScreen properties={properties} saved={saved} onSearch={goSearch} onVoice={startVoice} voiceStatus={voiceStatus} onSelect={setSelected} onSave={toggleSave}/> : screen === "search" ? <SearchScreen properties={filtered} query={queryText} setQuery={setQueryText} location={location} setLocation={setLocation} maxRent={maxRent} setMaxRent={setMaxRent} beds={beds} setBeds={setBeds} type={type} setType={setType} sort={sort} setSort={setSort} saved={saved} onSave={toggleSave} onSelect={setSelected} onVoice={startVoice} voiceStatus={voiceStatus} onSaveRequirement={saveRequirement} onAiSearch={runAiSearch} aiBusy={aiBusy} aiSummary={aiSummary}/> : screen === "landlord" && (profile?.role === "landlord" || profile?.role === "admin") ? <LandlordScreen properties={properties.filter(p => p.ownerId === currentUser.uid)} meetings={meetings.filter(m => m.ownerId === currentUser.uid)} bookings={bookings.filter(b => b.ownerId === currentUser.uid)} onAdd={() => setShowAdd(true)} onToggle={updateAvailability} onMeeting={updateMeeting} meetingMessages={meetingMessages} messageDrafts={messageDrafts} setMessageDrafts={setMessageDrafts} onSendMessage={sendMeetingMessage}/> : screen === "tenant" ? <TenantScreen notifications={notifications} onMarkNotificationRead={markNotificationRead} meetings={meetings.filter(m => m.tenantId === currentUser.uid)} recommendations={recommendedProperties} recommendationsBusy={recommendationsBusy} recommendationsMessage={recommendationsMessage} onLoadRecommendations={loadRecommendations} bookings={bookings.filter(b => b.tenantId === currentUser.uid)} savedProperties={savedProperties} propertyById={propertyById} onSelect={setSelected} onRemoveSave={toggleSave} review={review} setReview={setReview} rating={rating} setRating={setRating} onReview={onReview} onPayment={onPayment} meetingMessages={meetingMessages} messageDrafts={messageDrafts} setMessageDrafts={setMessageDrafts} onSendMessage={sendMeetingMessage}/> : profile?.role === "admin" ? <AdminScreen properties={properties} onModerate={moderateProperty} complaints={complaints} onComplaint={updateComplaint} transactions={transactions} onRefund={updateTransaction}/> : <div className="panel"><h2>Admin access required</h2><p>This area is available to accounts with the admin role. For the demo, change your user role to <code>admin</code> in the Firebase Console users collection.</p></div>}
        </div>
      </section>
      {showAdd && <div className="modal-backdrop" onClick={() => setShowAdd(false)}><div className="modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><h2>Add a property</h2><p>Create a listing saved to Firebase Firestore.</p></div><button className="icon-button" onClick={() => setShowAdd(false)}><X/></button></div><form className="form-grid" onSubmit={createListing}>
        <label className="full">Listing title<input required value={newListing.title} onChange={e => setNewListing({...newListing,title:e.target.value})} placeholder="e.g. Family apartment in DHA"/></label>
        <label>Area / neighbourhood<input required value={newListing.area} onChange={e => setNewListing({...newListing,area:e.target.value})} placeholder="e.g. DHA Phase 6"/></label>
        <label>Monthly rent (PKR)<input required type="number" min="1" value={newListing.rent} onChange={e => setNewListing({...newListing,rent:e.target.value})} placeholder="85000"/></label>
        <label>Bedrooms<select value={newListing.beds} onChange={e => setNewListing({...newListing,beds:e.target.value})}><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>
        <label>Bathrooms<select value={newListing.baths} onChange={e => setNewListing({...newListing,baths:e.target.value})}><option>1</option><option>2</option><option>3</option><option>4</option></select></label>
        <label>Size (sq. yd.)<input type="number" value={newListing.size} onChange={e => setNewListing({...newListing,size:e.target.value})}/></label>
        <label>Property type<select value={newListing.type} onChange={e => setNewListing({...newListing,type:e.target.value})}><option>Apartment</option><option>House</option><option>Portion</option></select></label>
        <label className="full">Confirmed facilities (comma separated)<input value={newListing.facilities} onChange={e => setNewListing({...newListing,facilities:e.target.value})} placeholder="e.g. Gas, water, parking, lift"/></label>
        <label className="full">Description<textarea rows={3} value={newListing.description} onChange={e => setNewListing({...newListing,description:e.target.value})} placeholder="Describe only confirmed property details."/></label>
        <div className="full"><button type="button" className="btn btn-outline" disabled={descriptionBusy} onClick={generateListingDescription}><Sparkles size={15}/>{descriptionBusy ? "Generating..." : "Generate description with AI"}</button><p className="muted">AI uses the details entered above. Review and edit the draft before publishing.</p></div>
        <div className="full"><button type="button" className="btn btn-light" disabled={screeningBusy} onClick={runListingScreen}><ShieldCheck size={15}/>{screeningBusy ? "Checking listing..." : "Run AI & duplicate safety checks"}</button><p className="muted">Checks internal consistency, possible duplicates and unusual rent compared with similar listings in your saved dataset.</p>
        {listingScreen && <div className="listing-screen-result"><b>Listing quality score: {listingScreen.qualityScore}/100</b><p>{listingScreen.qualityIssues.length ? "Completeness improvements:" : "The listing passed the basic completeness checks."}</p>{listingScreen.qualityIssues.length > 0 && <ul>{listingScreen.qualityIssues.map((issue,i)=><li key={i}>{issue}</li>)}</ul>}<b>Consistency review: {listingScreen.riskLevel.toUpperCase()} RISK INDICATOR</b><p>{listingScreen.summary}</p>{listingScreen.flags.length ? <ul>{listingScreen.flags.map((flag,i)=><li key={i}>{flag}</li>)}</ul>:<p>No clear internal contradictions detected. This is not proof that a listing is genuine.</p>}<small>Screening is advisory only. Please review all details before publishing.</small></div>}</div>
        <div className="full form-note"><AlertTriangle size={15}/> Demo listing. Verification and real media uploads are not connected yet.</div>
        <div className="full modal-actions"><button type="button" className="btn btn-light" onClick={() => setShowAdd(false)}>Cancel</button><button className="btn btn-primary" type="submit"><Plus size={16}/> Publish listing</button></div>
      </form></div></div>}
    </main>
  );
}

function mergeById(existing: any[], incoming: any[]) { const map = new Map<string, any>(); existing.forEach(x => map.set(String(x.id), x)); incoming.forEach(x => map.set(String(x.id), x)); return Array.from(map.values()); }
function titleCase(value: string) { return String(value || "").replace(/[_-]/g, " ").replace(/\b\w/g, c => c.toUpperCase()); }
function firebaseAuthMessage(code: string, fallback: string) { const messages: Record<string,string> = { "auth/email-already-in-use": "This email is already registered. Try signing in.", "auth/invalid-email": "Please enter a valid email address.", "auth/weak-password": "Use a stronger password (at least 6 characters).", "auth/invalid-credential": "Email or password is incorrect.", "auth/network-request-failed": "Network error. Check your internet connection." }; return messages[code] || fallback; }

function SectionHeading({eyebrow,title,description,action}:any) {
  return <div className="section-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}
function PropertyCard({p,saved,onSave,onSelect}:any) {
  return <article className="property-card">
    <div className="property-image" style={{backgroundImage:`url("${p.image}")`}}>
      <span className="image-tag">{p.verified ? <><BadgeCheck size={13}/> Verified owner</> : "Verification pending"}</span>
      <button className={`save-btn ${saved ? "saved":""}`} onClick={onSave} aria-label="Save property"><Heart size={17} fill={saved ? "currentColor":"none"}/></button>
      {p.match && <span className="match-tag"><Sparkles size={12}/>{p.match}% match</span>}
    </div>
    <div className="property-body">
      <div className="property-top"><div><div className="property-area"><MapPin size={13}/>{p.area}, {p.city}</div><h3>{p.title}</h3></div><div className="rating"><Star size={13} fill="currentColor"/>{p.ownerRating.toFixed(1)}</div></div>
      <div className="property-specs"><span><BedDouble size={15}/>{p.beds} beds</span><span><Bath size={15}/>{p.baths} baths</span><span><Ruler size={15}/>{p.size} sq yd</span></div>
      {p.matchReasons?.length > 0 && <div className="match-explanation"><small><b>Why this matches:</b> {p.matchReasons.join(" · ")}</small></div>}
      {typeof p.landlordCompatibility === "number" && <div className="landlord-fit"><div><b>Tenant–landlord fit</b><strong>{p.landlordCompatibility}%</strong></div><small>{(p.landlordReasons || []).join(" · ")}</small><em>Based on current listing verification and landlord rating; not historical behaviour.</em></div>}
      <div className="card-footer"><div><b>{money(p.rent)}</b><small>/ month</small></div><button className="btn btn-outline btn-sm" onClick={onSelect}>View details <ArrowRight size={14}/></button></div>
    </div>
  </article>;
}
function HomeScreen({properties,saved,onSearch,onVoice,voiceStatus,onSelect,onSave}:any) {
  return <>
    <div className="hero">
      <div className="hero-copy"><div className="hero-kicker"><Sparkles size={14}/> A smarter way to rent</div><h1>Find a place<br/>that feels like <em>home.</em></h1><p>Discover verified rental listings, compare your best matches and rent with greater confidence.</p>
        <div className="hero-search"><Search size={19}/><input id="hero-query" placeholder="Area, neighbourhood or what you need..." onKeyDown={e => e.key === "Enter" && onSearch((e.target as HTMLInputElement).value)}/><button className="voice-btn" onClick={onVoice} title="Voice search"><Mic size={18}/></button><button className="btn btn-primary" onClick={() => onSearch((document.getElementById("hero-query") as HTMLInputElement)?.value || "")}>Search homes</button></div>
        {voiceStatus && <div className="voice-status">{voiceStatus}</div>}
        <div className="hero-trust"><span><ShieldCheck size={15}/> Verification-focused</span><span><Heart size={15}/> Better matches</span><span><FileText size={15}/> Digital agreements</span></div>
      </div>
      <div className="hero-visual"><div className="hero-photo"/><div className="floating-match"><div className="match-icon"><Sparkles size={17}/></div><div><b>Smart matching</b><small>Homes that fit your needs</small></div><strong>AI</strong></div><div className="floating-rating"><div className="avatar">AK</div><div><b>Trust matters</b><small>Ratings built on rental history</small></div><ShieldCheck size={19}/></div></div>
    </div>
    <div className="stats-strip"><div><b>Verified-first</b><span>Trust-led listings</span></div><div><b>Smart discovery</b><span>Preference-based matching</span></div><div><b>Clear process</b><span>Meet, agree and document</span></div><div><b>One platform</b><span>Tenants and landlords</span></div></div>
    <div className="section-row"><div><div className="eyebrow">CURATED FOR YOU</div><h2>Featured properties</h2><p>Explore sample homes available in Karachi.</p></div><button className="text-link" onClick={() => onSearch("")}>Explore all homes <ArrowRight size={16}/></button></div>
    <div className="property-grid">{properties.filter((p:any)=>p.available).slice(0,3).map((p:any)=><PropertyCard key={p.id} p={{...p,match:p.verified?94:82}} saved={saved.includes(p.id)} onSave={()=>onSave(p.id)} onSelect={()=>onSelect(p)}/>)}</div>
    <div className="how-strip"><div><span className="step-number">01</span><b>Tell us what you need</b><small>Use voice or simple filters.</small></div><ArrowRight/><div><span className="step-number">02</span><b>Compare your matches</b><small>Review homes and owner details.</small></div><ArrowRight/><div><span className="step-number">03</span><b>Meet with confidence</b><small>Keep the rental journey organised.</small></div></div>
  </>;
}
function SearchScreen(props:any) {
  const {properties,query,setQuery,location,setLocation,maxRent,setMaxRent,beds,setBeds,type,setType,sort,setSort,saved,onSave,onSelect,onVoice,voiceStatus,onSaveRequirement,onAiSearch,aiBusy,aiSummary}=props;
  return <>
    <SectionHeading eyebrow="PROPERTY DISCOVERY" title="Find your next home" description="Filter available listings and compare your best-fit recommendations."/>
    <div className="search-layout">
      <aside className="filter-panel"><div className="filter-title"><SlidersHorizontal size={17}/><b>Filters</b><button onClick={()=>{setQuery("");setLocation("");setMaxRent("120000");setBeds("Any");setType("Any");}}>Reset</button></div>
        <label>Keyword<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Area, title, facilities..."/></label>
        <label>Neighbourhood<input value={location} onChange={e=>setLocation(e.target.value)} placeholder="e.g. DHA, Clifton"/></label>
        <label>Maximum monthly rent <strong>{money(Number(maxRent)||0)}</strong><input type="range" min="20000" max="200000" step="5000" value={maxRent} onChange={e=>setMaxRent(e.target.value)}/></label>
        <label>Bedrooms<select value={beds} onChange={e=>setBeds(e.target.value)}><option>Any</option><option>1</option><option>2</option><option>3</option><option>4</option></select></label>
        <label>Property type<select value={type} onChange={e=>setType(e.target.value)}><option>Any</option><option>Apartment</option><option>House</option><option>Portion</option></select></label>
        <button className="btn btn-primary full-btn" onClick={()=>onAiSearch()} disabled={aiBusy}><Sparkles size={16}/> {aiBusy ? "Understanding..." : "AI search"}</button>
        <button className="btn btn-outline full-btn" onClick={onVoice}><Mic size={16}/> Search by voice</button>
        {aiSummary && <small className="muted">{aiSummary}</small>}
        {voiceStatus && <small className="muted">{voiceStatus}</small>}
        <button className="btn btn-outline full-btn" onClick={onSaveRequirement}><FileText size={15}/> Save these requirements</button>
      </aside>
      <div className="results-area"><div className="results-toolbar"><div><b>{properties.length} homes found</b><small>Explainable match scores use budget, location, bedrooms, facilities and listing trust signals</small></div><select value={sort} onChange={e=>setSort(e.target.value)}><option value="match">Best match</option><option value="rent-low">Rent: low to high</option><option value="rent-high">Rent: high to low</option></select></div>
        {properties.length ? <div className="property-grid">{properties.map((p:any)=><PropertyCard key={p.id} p={p} saved={saved.includes(p.id)} onSave={()=>onSave(p.id)} onSelect={()=>onSelect(p)}/>)}</div> : <div className="empty-state"><Search size={28}/><h3>No properties found</h3><p>Try increasing your budget or changing the filters.</p></div>}
      </div>
    </div>
  </>;
}
function PropertyDetail({property:p,saved,onSave,onBack,onMeeting,onAnalyzePrice,priceAnalysis,priceAnalysisBusy}:any) {
  return <div className="detail-page"><button className="back-link" onClick={onBack}>← Back to listings</button>
    <div className="detail-hero" style={{backgroundImage:`url("${p.image}")`}}><span className="image-tag"><BadgeCheck size={13}/> {p.verified?"Verified owner":"Verification pending"}</span><button className={`save-btn ${saved?"saved":""}`} onClick={onSave}><Heart fill={saved?"currentColor":"none"}/></button></div>
    <div className="detail-columns"><div className="detail-main"><div className="eyebrow">{p.type.toUpperCase()} · {p.quality.toUpperCase()}</div><h1>{p.title}</h1><div className="detail-location"><MapPin size={16}/>{p.area}, {p.city}</div>
      <div className="detail-specs"><span><BedDouble/>{p.beds} Bedrooms</span><span><Bath/>{p.baths} Bathrooms</span><span><Ruler/>{p.size} sq yd</span></div>
      <h3>About this property</h3><p className="body-copy">{p.description}</p>
      <h3>Rental price intelligence</h3>
      <div className="panel price-intelligence-panel">
        <div className="panel-heading"><div><b>Is this rent reasonable?</b><p>Compare the asking rent with similar active RentalAI listings.</p></div><Sparkles size={19}/></div>
        <button className="btn btn-outline" onClick={onAnalyzePrice} disabled={priceAnalysisBusy}><Sparkles size={15}/>{priceAnalysisBusy ? "Analyzing rent..." : "Analyze rental price"}</button>
        {priceAnalysis && <div className="price-analysis-result">
          {priceAnalysis.status === "insufficient_data" ? <>
            <b>Not enough comparable listings yet</b>
            <p>{priceAnalysis.message}</p>
            <small>{priceAnalysis.comparableCount} comparable listing(s) found.</small>
          </> : <>
            <div className="price-analysis-status"><b>{priceAnalysis.status === "below_market" ? "Below platform range" : priceAnalysis.status === "above_market" ? "Above platform range" : "Within platform range"}</b><span>{priceAnalysis.differencePercent > 0 ? "+" : ""}{priceAnalysis.differencePercent}% vs comparison median</span></div>
            <div className="price-analysis-grid">
              <div><small>Indicative range</small><b>{money(priceAnalysis.estimatedLow)} – {money(priceAnalysis.estimatedHigh)}</b></div>
              <div><small>Comparison median</small><b>{money(priceAnalysis.medianRent)}</b></div>
              <div><small>Comparable listings</small><b>{priceAnalysis.comparableCount}</b></div>
            </div>
            <p>{priceAnalysis.explanation}</p>
          </>}
          <small className="price-disclaimer">{priceAnalysis.source}. {priceAnalysis.disclaimer}</small>
        </div>}
      </div>
      <h3>Facilities</h3><div className="facility-list">{(p.facilities || []).map((f:string)=><span key={f}><Check size={14}/>{f}</span>)}</div>
      <h3>Property video tour</h3><div className="video-frame"><iframe src={p.video} title="Sample property video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen/><div className="video-caption"><Video size={14}/> Sample video embed — replace with the landlord's actual property tour.</div></div>
      <h3>Location</h3><div className="map-placeholder"><MapPin size={24}/><b>{p.area}, Karachi</b><small>Map preview placeholder. Connect a maps provider for live location.</small></div>
    </div><aside className="booking-card"><div className="eyebrow">MONTHLY RENT</div><div className="detail-price">{money(p.rent)}<small>/ month</small></div><div className="owner-box"><div className="avatar">{p.owner.split(" ").map((x:string)=>x[0]).join("").slice(0,2)}</div><div><b>{p.owner}</b><small><Star size={12} fill="currentColor"/> {p.ownerRating.toFixed(1)} landlord rating</small></div></div><div className="owner-verified">{p.verified?<><ShieldCheck size={15}/> Identity verified (demo record)</>:<><Clock size={15}/> Verification pending</>}</div><button className="btn btn-primary full-btn" onClick={onMeeting}>Request a meeting <ArrowRight size={16}/></button><p className="fine-print">No payment is taken in this demo. Confirm the property and owner details before making any real-world commitment.</p></aside></div>
  </div>;
}
function LandlordScreen({properties,meetings,bookings,onAdd,onToggle,onMeeting,meetingMessages,messageDrafts,setMessageDrafts,onSendMessage}:any) {
  const availableProperties = properties.filter((p:any)=>p.available);
  const unavailableProperties = properties.length - availableProperties.length;
  const monthlyAskingRent = availableProperties.reduce((sum:number,p:any)=>sum+(Number(p.rent)||0),0);
  const confirmedMeetings = meetings.filter((m:any)=>String(m.status).toLowerCase()==="confirmed").length;
  const pendingMeetings = meetings.filter((m:any)=>["requested","pending"].includes(String(m.status).toLowerCase())).length;
  const declinedMeetings = meetings.filter((m:any)=>String(m.status).toLowerCase()==="declined").length;
  const propertyPerformance = properties.map((p:any)=>({
    ...p,
    meetingCount: meetings.filter((m:any)=>String(m.propertyId)===String(p.id)).length,
    confirmedCount: meetings.filter((m:any)=>String(m.propertyId)===String(p.id) && String(m.status).toLowerCase()==="confirmed").length,
    bookingCount: bookings.filter((b:any)=>String(b.propertyId)===String(p.id)).length
  })).sort((a:any,b:any)=>b.meetingCount-a.meetingCount || b.bookingCount-a.bookingCount);
  return <>
    <SectionHeading eyebrow="LANDLORD WORKSPACE" title="Manage your properties" description="Publish listings, manage availability and respond to tenant meeting requests." action={<button className="btn btn-primary" onClick={onAdd}><Plus size={16}/> Add property</button>}/>
    <div className="metric-grid"><Metric icon={<Building2/>} label="Total listings" value={properties.length}/><Metric icon={<CheckCircle2/>} label="Available listings" value={availableProperties.length}/><Metric icon={<CalendarDays/>} label="Viewing requests" value={meetings.length}/><Metric icon={<Wallet/>} label="Monthly asking rent" value={money(monthlyAskingRent)}/></div>
    <div className="metric-grid"><Metric icon={<CheckCircle2/>} label="Confirmed viewings" value={confirmedMeetings}/><Metric icon={<Clock/>} label="Pending requests" value={pendingMeetings}/><Metric icon={<X/>} label="Declined requests" value={declinedMeetings}/><Metric icon={<Building2/>} label="Unavailable listings" value={unavailableProperties}/></div>
    <div className="panel"><div className="panel-heading"><div><h2>My listings</h2><p>Availability changes are saved to your Firebase database.</p></div><span className="soft-tag">Firebase connected</span></div>
      {properties.length ? <div className="table-wrap"><table><thead><tr><th>Property</th><th>Monthly rent</th><th>Bedrooms</th><th>Status</th><th>Action</th></tr></thead><tbody>{properties.map((p:any)=><tr key={p.id}><td><div className="table-property"><img src={p.image} alt=""/><div><b>{p.title}</b><small>{p.area}</small></div></div></td><td>{money(p.rent)}</td><td>{p.beds}</td><td><span className={`status ${p.available?"green":"gray"}`}>{p.available?"Available":"Unavailable"}</span></td><td><button className="btn btn-light btn-sm" onClick={()=>onToggle(p.id)}>{p.available?"Mark unavailable":"Make available"}</button></td></tr>)}</tbody></table></div>:<div className="empty-state"><Building2/><h3>No listings yet</h3><p>Add your first demo property to get started.</p></div>}
    </div>
    <div className="panel"><div className="panel-heading"><div><h2>Property performance</h2><p>Viewing requests and booking records linked to each listing. These are activity counts, not page views or collected revenue.</p></div><span className="soft-tag">{properties.length} properties</span></div>
      {propertyPerformance.length ? <div className="table-wrap"><table><thead><tr><th>Property</th><th>Monthly rent</th><th>Viewings</th><th>Confirmed</th><th>Booking records</th></tr></thead><tbody>{propertyPerformance.map((p:any)=><tr key={p.id}><td><div className="table-property"><img src={p.image} alt=""/><div><b>{p.title}</b><small>{p.area}</small></div></div></td><td>{money(Number(p.rent)||0)}</td><td>{p.meetingCount}</td><td><span className="status green">{p.confirmedCount}</span></td><td>{p.bookingCount}</td></tr>)}</tbody></table></div>:<div className="empty-inline">Add a property to start tracking its performance.</div>}
    </div>
    <div className="panel"><div className="panel-heading"><div><h2>Meeting requests</h2><p>Review and update tenant meeting requests.</p></div><span className="soft-tag">{pendingMeetings} pending</span></div><div className="meeting-list">{meetings.length ? meetings.map((m:any)=><><div className="meeting-row" key={m.id}><div className="meeting-icon"><CalendarDays/></div><div className="meeting-info"><b>{m.property}</b><small>{m.tenant} · {m.date}</small></div><span className={`status ${m.status==="Confirmed"?"green":"amber"}`}>{m.status}</span><div className="meeting-actions"><button className="btn btn-light btn-sm" onClick={()=>onMeeting(m.id,"Confirmed")}><Check size={14}/> Confirm</button><button className="btn btn-light btn-sm" onClick={()=>onMeeting(m.id,"Declined")}><X size={14}/> Decline</button></div></div><div className="meeting-chat"><div className="chat-messages">{meetingMessages.filter((msg:any)=>msg.meetingId===String(m.id)).sort((a:any,b:any)=>(a.createdAt?.seconds||0)-(b.createdAt?.seconds||0)).map((msg:any)=><div className={`chat-message ${msg.senderId===m.ownerId?"sent":"received"}`} key={msg.id}><b>{msg.senderName}</b><p>{msg.text}</p><small>{msg.createdAt?.seconds ? new Date(msg.createdAt.seconds*1000).toLocaleString() : "Just now"}</small></div>)}</div><div className="chat-compose"><input value={messageDrafts[String(m.id)] || ""} maxLength={1000} placeholder="Message the tenant..." onChange={e=>setMessageDrafts((prev:any)=>({...prev,[String(m.id)]:e.target.value}))}/><button className="btn btn-primary btn-sm" onClick={()=>onSendMessage(m)} disabled={!(messageDrafts[String(m.id)] || "").trim()}><Send size={14}/> Send</button></div></div></>):<div className="empty-inline">No tenant viewing requests yet. Your requests will appear here when tenants ask to view your properties.</div>}</div></div>
  </>;
}
function TenantScreen({notifications,onMarkNotificationRead,meetings,recommendations,recommendationsBusy,recommendationsMessage,onLoadRecommendations,bookings,savedProperties,propertyById,onSelect,onRemoveSave,review,setReview,rating,setRating,onReview,onPayment,meetingMessages,messageDrafts,setMessageDrafts,onSendMessage}:any) {
  return <>
    <SectionHeading eyebrow="TENANT WORKSPACE" title="Your rental journey" description="Track saved homes, meeting requests, bookings and feedback."/>
    <div className="metric-grid"><Metric icon={<Heart/>} label="Saved homes" value={savedProperties.length}/><Metric icon={<CalendarDays/>} label="Viewing requests" value={meetings.length}/><Metric icon={<Wallet/>} label="Rental bookings" value={bookings.length}/><Metric icon={<Bell/>} label="Unread alerts" value={notifications.filter((n:any)=>!n.read).length}/></div>
    <div className="panel"><div className="panel-heading"><div><h2>Recommended for you</h2><p>AI ranks available homes using your saved requirements and shortlisted properties.</p></div><button className="btn btn-primary btn-sm" onClick={onLoadRecommendations} disabled={recommendationsBusy}><Sparkles size={14}/>{recommendationsBusy ? "Finding matches..." : "Refresh recommendations"}</button></div>
      {recommendationsMessage && <p className="muted">{recommendationsMessage}</p>}
      {recommendations.length ? <div className="property-grid">{recommendations.map((p:any)=><article className="property-card" key={p.id}><div className="property-image" style={{backgroundImage:`url("${p.image}")`}}><span className="match-tag"><Sparkles size={12}/>{p.score}% match</span></div><div className="property-body"><div className="property-area"><MapPin size={13}/>{p.area}, {p.city}</div><h3>{p.title}</h3><div className="property-specs"><span><BedDouble size={15}/>{p.beds} beds</span><span><Bath size={15}/>{p.baths} baths</span><span><Ruler size={15}/>{p.size} sq yd</span></div><p>{p.explanation}</p><small className="muted">{(p.reasons || []).join(" · ")}</small><div className="card-footer"><b>{money(p.rent)} / month</b><button className="btn btn-outline btn-sm" onClick={()=>onSelect(propertyById(Number(p.id)) || p)}>View details <ArrowRight size={14}/></button></div></div></article>)}</div> : <div className="empty-inline">No recommendations loaded yet. Select Refresh recommendations to generate your shortlist.</div>}
    </div>
    <div className="panel"><div className="panel-heading"><div><h2>New homes matching your requirements</h2><p>RentalAI checks new listings against the requirements you have saved.</p></div><span className="soft-tag">{notifications.filter((n:any)=>!n.read).length} unread</span></div>
      {notifications.length ? notifications.slice().sort((a:any,b:any)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0)).map((n:any)=><div className="saved-row" key={n.id}><div className="booking-icon"><Bell/></div><div><b>{n.propertyTitle}</b><small>{n.area} · {money(n.rent)} · {n.matchScore}% requirement match</small><small>{n.message}</small><button className="text-link" onClick={()=>{const p=propertyById(n.propertyId);if(p)onSelect(p);onMarkNotificationRead(n.id);}}>View matching property</button></div>{!n.read&&<button className="btn btn-light btn-sm" onClick={()=>onMarkNotificationRead(n.id)}>Mark read</button>}</div>):<div className="empty-inline">No new matching properties yet. Save your requirements from Property Search to receive alerts.</div>}
    </div>
    <div className="panel"><div className="panel-heading"><div><h2>Viewing requests</h2><p>Track your property viewing requests and landlord responses.</p></div><span className="soft-tag">{meetings.length} total</span></div>
      {meetings.length ? meetings.slice().sort((a:any,b:any)=>String(b.date||"").localeCompare(String(a.date||""))).map((m:any)=><><div className="booking-row" key={m.id}><div className="booking-icon"><CalendarDays/></div><div className="booking-info"><b>{m.property || "Property viewing"}</b><small>{m.date || "Date to be confirmed"}</small><span className={`status ${String(m.status).toLowerCase()==="confirmed"?"green":"amber"}`}>{m.status || "Pending"}</span></div>{propertyById(m.propertyId) && <button className="btn btn-light btn-sm" onClick={()=>onSelect(propertyById(m.propertyId))}>View property</button>}</div><div className="meeting-chat"><div className="chat-messages">{meetingMessages.filter((msg:any)=>msg.meetingId===String(m.id)).sort((a:any,b:any)=>(a.createdAt?.seconds||0)-(b.createdAt?.seconds||0)).map((msg:any)=><div className={`chat-message ${msg.senderId===m.tenantId?"sent":"received"}`} key={msg.id}><b>{msg.senderName}</b><p>{msg.text}</p><small>{msg.createdAt?.seconds ? new Date(msg.createdAt.seconds*1000).toLocaleString() : "Just now"}</small></div>)}</div><div className="chat-compose"><input value={messageDrafts[String(m.id)] || ""} maxLength={1000} placeholder="Message the landlord..." onChange={e=>setMessageDrafts((prev:any)=>({...prev,[String(m.id)]:e.target.value}))}/><button className="btn btn-primary btn-sm" onClick={()=>onSendMessage(m)} disabled={!(messageDrafts[String(m.id)] || "").trim()}><Send size={14}/> Send</button></div></div></>):<div className="empty-inline">You have not requested a viewing yet. Explore available homes and request a meeting from a property details page.</div>}
    </div>
    <div className="two-col"><div className="panel"><div className="panel-heading"><div><h2>My bookings</h2><p>Rental booking and payment status.</p></div></div>
      {bookings.length ? bookings.map((b:any)=><div className="booking-row" key={b.id}><div className="booking-icon"><CalendarDays/></div><div className="booking-info"><b>{propertyById(b.propertyId)?.title || "Property listing"}</b><small>{b.date} · {b.feeStatus}</small><span className={`status ${b.status==="Confirmed"?"green":"amber"}`}>{b.status}</span></div><button className="btn btn-light btn-sm" onClick={onPayment}><Wallet size={14}/> Demo payment</button></div>):<div className="empty-inline">No rental bookings yet.</div>}
    </div><div className="panel"><div className="panel-heading"><div><h2>Saved properties</h2><p>Your shortlist.</p></div></div>
      {savedProperties.length ? savedProperties.map((p:any)=><div className="saved-row" key={p.id}><img src={p.image} alt=""/><div><b>{p.title}</b><small>{p.area} · {money(p.rent)}</small><button className="text-link" onClick={()=>onSelect(p)}>View property</button></div><button className="icon-button" onClick={()=>onRemoveSave(p.id)}><Trash2 size={15}/></button></div>):<div className="empty-inline">No saved properties yet.</div>}
    </div></div>
    <div className="panel review-panel"><div className="panel-heading"><div><h2>Share rental feedback</h2><p>Only submit feedback about a genuine interaction. Reviews are subject to moderation.</p></div></div><div className="review-form"><label>Your rating<select value={rating} onChange={e=>setRating(e.target.value)}><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Average</option><option value="2">2 — Poor</option><option value="1">1 — Very poor</option></select></label><label className="review-text">Your experience<textarea rows={3} value={review} onChange={e=>setReview(e.target.value)} placeholder="Describe your verified interaction..."/></label><button className="btn btn-primary" onClick={onReview}><Send size={15}/> Submit for moderation</button></div></div>
  </>;
}
function AdminScreen({properties,onModerate,complaints,onComplaint,transactions,onRefund}:any) {
  const [moderationReasons, setModerationReasons] = useState<Record<string,string>>({});
  const pending = properties.filter((p:any)=>p.moderationStatus === "pending" || (!p.verified && p.moderationStatus !== "rejected"));
  const reviewedListings = properties.filter((p:any)=>p.moderationStatus === "approved" || p.moderationStatus === "rejected");
  const flaggedListings = properties.filter((p:any)=>p.riskLevel==="medium" || p.riskLevel==="high" || (p.riskFlags || []).length>0);
  return <>
    <SectionHeading eyebrow="PLATFORM GOVERNANCE" title="Admin control centre" description="Review listings, monitor complaints and inspect demo transactions."/>
    <div className="metric-grid"><Metric icon={<Users/>} label="Registered users" value="248"/><Metric icon={<Building2/>} label="Property listings" value={properties.length}/><Metric icon={<ShieldCheck/>} label="Pending verification" value={pending.length}/><Metric icon={<CircleDollarSign/>} label="Demo transactions" value={transactions.length}/></div>
    <div className="panel"><div className="panel-heading"><div><h2>Property moderation queue</h2><p>Review listing details and screening signals. Approval is an admin decision; it does not independently prove ownership or identity.</p></div><span className="soft-tag">{pending.length} awaiting review</span></div>
      {pending.length ? <div className="table-wrap"><table><thead><tr><th>Property / owner</th><th>Area / rent</th><th>Screening</th><th>Admin decision</th></tr></thead><tbody>{pending.map((p:any)=><tr key={p.id}><td><b>{p.title}</b><small>{p.owner}</small></td><td>{p.area}<small>{money(p.rent)} / month</small></td><td><span className={`status ${p.riskLevel==="high"?"red":p.riskLevel==="medium"?"amber":"green"}`}>{String(p.riskLevel || "not screened").toUpperCase()}</span><small>{p.riskSummary || "No AI screening summary stored."}</small>{(p.riskFlags || []).map((flag:string,i:number)=><small key={i}>• {flag}</small>)}</td><td><textarea rows={2} value={moderationReasons[String(p.id)] || ""} onChange={e=>setModerationReasons(prev=>({...prev,[String(p.id)]:e.target.value}))} placeholder="Decision note (required for rejection)"/><div className="meeting-actions"><button className="btn btn-primary btn-sm" onClick={()=>onModerate(p.id,"approved",moderationReasons[String(p.id)] || "")}><Check size={14}/> Approve & verify</button><button className="btn btn-light btn-sm" onClick={()=>onModerate(p.id,"rejected",moderationReasons[String(p.id)] || "")}><X size={14}/> Reject</button></div></td></tr>)}</tbody></table></div>:<div className="empty-inline">No pending listings require moderation.</div>}
    </div>
    <div className="panel"><div className="panel-heading"><div><h2>Moderation history</h2><p>Previously reviewed listings and the stored administrator decision.</p></div><span className="soft-tag">{reviewedListings.length} reviewed</span></div>
      {reviewedListings.length ? <div className="table-wrap"><table><thead><tr><th>Property</th><th>Decision</th><th>Reason / note</th><th>Reviewer</th></tr></thead><tbody>{reviewedListings.map((p:any)=><tr key={p.id}><td><b>{p.title}</b><small>{p.area}</small></td><td><span className={`status ${p.moderationStatus==="approved"?"green":"red"}`}>{p.moderationStatus}</span></td><td>{p.moderationReason || "No note supplied."}</td><td>{p.reviewedBy || "—"}</td></tr>)}</tbody></table></div>:<div className="empty-inline">No moderation decisions have been recorded yet.</div>}
    </div>
    <div className="panel"><div className="panel-heading"><div><h2>AI listing risk review</h2><p>Flags are screening signals only. Review evidence independently before taking action.</p></div><span className="soft-tag">{flaggedListings.length} flagged</span></div>
      {flaggedListings.length ? flaggedListings.map((p:any)=><div className="complaint-row" key={p.id}><div className="complaint-icon"><AlertTriangle/></div><div className="complaint-info"><b>{p.title} · {p.area}</b><small>{p.riskSummary || "Listing requires manual review."}</small>{(p.riskFlags||[]).map((flag:string,i:number)=><small key={i}>• {flag}</small>)}<span className={`status ${p.riskLevel==="high"?"red":"amber"}`}>{String(p.riskLevel||"review").toUpperCase()} review</span></div></div>):<div className="empty-inline">No listings currently flagged by the screening checks.</div>}
    </div>
    <div className="two-col"><div className="panel"><div className="panel-heading"><div><h2>Complaints & disputes</h2><p>Demo complaint queue.</p></div></div>{complaints.map((c:any)=><div className="complaint-row" key={c.id}><div className="complaint-icon"><AlertTriangle/></div><div className="complaint-info"><b>{c.subject}</b><small>{c.user}</small><span className={`status ${c.status==="Resolved"?"green":"amber"}`}>{c.status}</span></div><select value={c.status} onChange={e=>onComplaint(c.id,e.target.value)}><option>Open</option><option>Under review</option><option>Resolved</option></select></div>)}</div>
      <div className="panel"><div className="panel-heading"><div><h2>Payment oversight</h2><p>Demo records only; no actual funds move.</p></div></div>{transactions.map((t:any)=><div className="transaction-row" key={t.id}><div className="transaction-icon"><Wallet/></div><div className="transaction-info"><b>{t.id} · {t.user}</b><small>{money(t.amount)}</small></div><div className="transaction-action"><span className={`status ${t.status==="Completed"?"green":"amber"}`}>{t.status}</span>{(t.status==="Pending refund" || t.status==="Created" || t.status==="Completed")&&<button className="text-link" onClick={()=>onRefund(t.id)}>Mark refunded</button>}</div></div>)}</div></div>
  </>;
}
function Metric({icon,label,value}:any) {
  return <div className="metric-card"><div className="metric-icon">{icon}</div><div><small>{label}</small><b>{value}</b></div></div>;
}
