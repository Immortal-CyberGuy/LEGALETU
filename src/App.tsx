import React, { useState, useEffect } from 'react';
import Header from './components/Header';
import Hero from './components/Hero';
import Features from './components/Features.tsx';
import ChatInterface from './components/ChatInterface';
import DocumentUpload from './components/DocumentUpload';
import FormFilling from './components/FormFilling/FormFilling';
import AdvoTalk from './components/AdvoTalk';
import AdvoTalkRegistration from './components/AdvoTalkRegistration';
import AdvoTalkPortal from './components/AdvoTalkPortal';
import Footer from './components/Footer';
import Login from './components/Login';
import Signup from './components/Signup';
import AboutUs from './components/AboutUs.tsx';
import { TranslationProvider } from './contexts/TranslationContext';
import { auth } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import CaseLaws from './components/CaseLaws';
import EasterEgg from './components/EasterEgg.tsx';
import { TTSProvider } from './contexts/ttsContext';




const App: React.FC = () => {
  // Firebase authentication state
  const [user, setUser] = useState<{
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
    uid: string;
  } | null>(null);

  const owner = user?.uid || 'guest';

  // UI state for navigation and modals
  const [activeSection, setActiveSection] = useState('home');
  const [showLogin, setShowLogin] = useState(false);
  const [showSignup, setShowSignup] = useState(false);

  // Listen for Firebase auth state changes
  useEffect(() => {
    if (!auth) return;
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUser({
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL, 
          uid: firebaseUser.uid,
        });
      } else {
        setUser(null);
      }
    });
    return () => unsubscribe();
  }, []);
  

  const handleSectionChange = (section: string) => {
    setActiveSection(section);
    window.scrollTo(0, 0);
  };

  // Modal handlers
  const handleSwitchToSignup = () => {
    setShowLogin(false);
    setShowSignup(true);
  };

  const handleSwitchToLogin = () => {
    setShowSignup(false);
    setShowLogin(true);
  };

  const handleCloseAuth = () => {
    setShowLogin(false);
    setShowSignup(false);
  };

  // Logout handler
  const handleLogout = async () => {
    try {
      await auth?.signOut();
      setUser(null);
      setActiveSection('home');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  return (
    <TTSProvider>
      <TranslationProvider>
        <div className="min-h-screen flex flex-col bg-gray-50 overflow-x-hidden">
          <Header
            activeSection={activeSection}
            setActiveSection={handleSectionChange}
            onSignIn={auth ? () => setShowLogin(true) : undefined}
            user={user} 
            onLogout={handleLogout}
          />

          {/* Main Content */}
          <main className="flex-1 mt-16">
            {activeSection === 'home' && (
              <>
                <Hero setActiveSection={handleSectionChange} />
                <Features setActiveSection={handleSectionChange} />
              </>
            )}
            {activeSection === 'chat' && <ChatInterface key={owner} owner={owner} />}
            {activeSection === 'documents' && <DocumentUpload key={owner} owner={owner} />}
            {activeSection === 'forms' && <FormFilling />}
            {activeSection === 'advocate-chat' && <AdvoTalk key={owner} onNavigate={handleSectionChange} />}
            {activeSection === 'advocate-registration' && <AdvoTalkRegistration onNavigate={handleSectionChange} />}
            {activeSection === 'advocate-portal' && <AdvoTalkPortal onNavigate={handleSectionChange} />}
            {activeSection === 'about_us' && <AboutUs />}
            {activeSection === 'cases' && <CaseLaws />}
            {activeSection === 'easter' && <EasterEgg />}
          </main>

          <Footer setActiveSection={handleSectionChange} />


          {/* Auth Modals */}
          {showLogin && (
            <Login
              onSwitchToSignup={handleSwitchToSignup}
              onClose={handleCloseAuth}
              onLogin={handleCloseAuth}
            />
          )}
          {showSignup && (
            <Signup
              onSwitchToLogin={handleSwitchToLogin}
              onClose={handleCloseAuth}
              onSignup={handleCloseAuth}
            />
          )}
        </div>
      </TranslationProvider>
    </TTSProvider>
  );
};

export default App;