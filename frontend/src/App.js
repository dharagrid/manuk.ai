import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import './App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function App() {
  const [user, setUser] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [currentMessage, setCurrentMessage] = useState('');
  const [chatHistory, setChatHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [weatherData, setWeatherData] = useState(null);
  const [mandiPrices, setMandiPrices] = useState(null);
  const [language, setLanguage] = useState('kn'); // kn for Kannada, en for English
  const [activeTab, setActiveTab] = useState('chat'); // chat, weather, prices, storage

  // Input change handler

  // Test backend connection
  useEffect(() => {
    const testConnection = async () => {
      try {
        const response = await axios.get(`${API}/health`);
        console.log('Backend connection successful:', response.data);
      } catch (error) {
        console.error('Backend connection failed:', error);
      }
    };
    testConnection();
  }, []);

  // Registration/Login Component
  const AuthForm = () => {
    const [formData, setFormData] = useState({
      name: '',
      phone: '',
      location: 'Vijayapura',
      preferred_language: 'kn'
    });

    const handleSubmit = async (e) => {
      e.preventDefault();
      try {
        const response = await axios.post(`${API}/users/register`, formData);
        setUser(response.data);
        setLanguage(response.data.preferred_language);
        setShowAuth(false);
        localStorage.setItem('manuk_user', JSON.stringify(response.data));
      } catch (error) {
        console.error('Registration failed:', error);
        alert('Registration failed. Please try again.');
      }
    };

    return (
      <div className="auth-overlay" data-testid="auth-form">
        <div className="auth-form">
          <h2>🌾 Welcome to Manuk</h2>
          <p>Your AI Assistant for Grape Farming</p>
          <form onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder="Your Name / ನಿಮ್ಮ ಹೆಸರು"
              value={formData.name}
              onChange={(e) => setFormData({...formData, name: e.target.value})}
              required
              data-testid="name-input"
            />
            <input
              type="tel"
              placeholder="Phone Number / ದೂರವಾಣಿ ಸಂಖ್ಯೆ"
              value={formData.phone}
              onChange={(e) => setFormData({...formData, phone: e.target.value})}
              required
              data-testid="phone-input"
            />
            <select
              value={formData.location}
              onChange={(e) => setFormData({...formData, location: e.target.value})}
              data-testid="location-select"
            >
              <option value="Vijayapura">Vijayapura / ವಿಜಯಪುರ</option>
              <option value="Bagalkot">Bagalkot / ಬಾಗಲಕೋಟೆ</option>
              <option value="Bijapur">Bijapur / ಬಿಜಾಪುರ</option>
            </select>
            <select
              value={formData.preferred_language}
              onChange={(e) => setFormData({...formData, preferred_language: e.target.value})}
              data-testid="language-select"
            >
              <option value="kn">Kannada / ಕನ್ನಡ</option>
              <option value="en">English</option>
            </select>
            <button type="submit" data-testid="register-button">Register / ನೋಂದಾಯಿಸಿ</button>
          </form>
        </div>
      </div>
    );
  };

  // Chat Component
  const ChatInterface = () => {
    const inputRef = useRef(null);
    
    const sendMessage = async () => {
      const message = inputRef.current?.value?.trim();
      if (!message || !user) return;

      setIsLoading(true);
      const userMessage = { text: message, sender: 'user' };
      setChatHistory(prev => [...prev, userMessage]);
      
      // Clear the input immediately
      if (inputRef.current) {
        inputRef.current.value = '';
      }
      setCurrentMessage('');

      try {
        const response = await axios.post(`${API}/chat`, {
          user_id: user.id,
          message: message,
          location: user.location
        });

        const aiMessage = {
          text: response.data.response,
          sender: 'ai',
          query_type: response.data.query_type,
          english_response: response.data.english_response
        };

        setChatHistory(prev => [...prev, aiMessage]);
      } catch (error) {
        console.error('Chat error:', error);
        const errorMessage = {
          text: language === 'kn' ? 'ಕ್ಷಮಿಸಿ, ಏನಾದರೂ ತೊಂದರೆ ಆಗಿದೆ। ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ।' : 'Sorry, something went wrong. Please try again.',
          sender: 'ai',
          query_type: 'error'
        };
        setChatHistory(prev => [...prev, errorMessage]);
      } finally {
        setIsLoading(false);
      }
    };
    
    const handleInputChange = (e) => {
      setCurrentMessage(e.target.value);
    };
    
    const setSampleQuestion = (message) => {
      if (inputRef.current) {
        inputRef.current.value = message;
      }
      setCurrentMessage(message);
    };

    return (
      <div className="chat-container" data-testid="chat-container">
        <div className="chat-history">
          {chatHistory.length === 0 && (
            <div className="welcome-message">
              <h3>🌱 {language === 'kn' ? 'ನಮಸ್ಕಾರ!' : 'Welcome!'}</h3>
              <p>
                {language === 'kn' 
                  ? 'ನಾನು ಮಾನುಕ್, ನಿಮ್ಮ ದ್ರಾಕ್ಷಿ ಕೃಷಿ ಸಹಾಯಕ. ಹವಾಮಾನ, ಬೆಲೆಗಳು, ಅಥವಾ ಕೃಷಿ ಸಲಹೆಗಾಗಿ ಕೇಳಿ!' 
                  : 'I am Manuk, your grape farming assistant. Ask me about weather, prices, or farming advice!'}
              </p>
              <div className="sample-questions">
                <button 
                  onClick={() => setCurrentMessage(language === 'kn' ? 'ಇಂದು ಹವಾಮಾನ ಹೇಗಿದೆ?' : 'What is the weather today?')}
                  data-testid="weather-sample"
                >
                  {language === 'kn' ? '🌤️ ಹವಾಮಾನ' : '🌤️ Weather'}
                </button>
                <button 
                  onClick={() => setCurrentMessage(language === 'kn' ? 'ದ್ರಾಕ್ಷಿ ಬೆಲೆ ಎಷ್ಟು?' : 'What are grape prices?')}
                  data-testid="price-sample"
                >
                  {language === 'kn' ? '💰 ಬೆಲೆಗಳು' : '💰 Prices'}
                </button>
                <button 
                  onClick={() => setCurrentMessage(language === 'kn' ? 'ದ್ರಾಕ್ಷಿ ಗೆ ಯಾವ ರಸಗೊಬ್ಬರ ಬೇಕು?' : 'What fertilizer is needed for grapes?')}
                  data-testid="farming-sample"
                >
                  {language === 'kn' ? '🌱 ಕೃಷಿ ಸಲಹೆ' : '🌱 Farming Advice'}
                </button>
              </div>
            </div>
          )}
          
          {chatHistory.map((message, index) => (
            <div key={index} className={`message ${message.sender}`} data-testid={`message-${index}`}>
              <div className="message-content">
                {message.text}
                {message.query_type && (
                  <span className="query-type">{message.query_type}</span>
                )}
              </div>
            </div>
          ))}
          
          {isLoading && (
            <div className="message ai loading" data-testid="loading-message">
              <div className="message-content">
                {language === 'kn' ? 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ...' : 'Thinking...'}
              </div>
            </div>
          )}
        </div>
        
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); sendMessage(); }}>
          <input
            ref={inputRef}
            type="text"
            onChange={handleInputChange}
            placeholder={language === 'kn' ? 'ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಕೇಳಿ...' : 'Ask your question...'}
            disabled={isLoading}
            data-testid="chat-input"
            autoComplete="off"
            style={{ flex: 1 }}
          />
          <button 
            type="submit"
            disabled={isLoading || !currentMessage.trim()}
            data-testid="send-button"
          >
            {language === 'kn' ? 'ಕಳುಹಿಸಿ' : 'Send'}
          </button>
        </form>
      </div>
    );
  };

  // Weather Component
  const WeatherPanel = () => {
    useEffect(() => {
      if (user && activeTab === 'weather') {
        fetchWeather();
      }
    }, [user, activeTab]);

    const fetchWeather = async () => {
      try {
        const response = await axios.get(`${API}/weather/${user.location}`);
        setWeatherData(response.data);
      } catch (error) {
        console.error('Weather fetch failed:', error);
      }
    };

    if (!weatherData) {
      return (
        <div className="loading-panel" data-testid="weather-loading">
          <p>{language === 'kn' ? 'ಹವಾಮಾನ ಮಾಹಿತಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ...' : 'Loading weather data...'}</p>
        </div>
      );
    }

    return (
      <div className="weather-panel" data-testid="weather-panel">
        <h3>{language === 'kn' ? '🌤️ ಹವಾಮಾನ ವರದಿ' : '🌤️ Weather Report'}</h3>
        <div className="current-weather">
          <h4>{language === 'kn' ? 'ಇಂದಿನ ಹವಾಮಾನ' : 'Current Weather'} - {weatherData.location}</h4>
          <div className="weather-info">
            <span className="temperature">{Math.round(weatherData.current.temperature)}°C</span>
            <span className="humidity">{language === 'kn' ? 'ತೇವಾಂಶ' : 'Humidity'}: {weatherData.current.humidity}%</span>
            <span className="description">{weatherData.current.description}</span>
          </div>
        </div>
        
        <div className="forecast">
          <h4>{language === 'kn' ? '7 ದಿನಗಳ ಮುನ್ಸೂಚನೆ' : '7-Day Forecast'}</h4>
          <div className="forecast-grid">
            {weatherData.forecast.slice(0, 7).map((day, index) => (
              <div key={index} className="forecast-day" data-testid={`forecast-day-${index}`}>
                <div className="date">{new Date(day.date).toLocaleDateString()}</div>
                <div className="temp">{Math.round(day.temperature)}°C</div>
                <div className="desc">{day.description}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // Prices Component
  const PricesPanel = () => {
    useEffect(() => {
      if (user && activeTab === 'prices') {
        fetchPrices();
      }
    }, [user, activeTab]);

    const fetchPrices = async () => {
      try {
        const response = await axios.get(`${API}/prices/${user.location}`);
        setMandiPrices(response.data);
      } catch (error) {
        console.error('Prices fetch failed:', error);
      }
    };

    if (!mandiPrices) {
      return (
        <div className="loading-panel" data-testid="prices-loading">
          <p>{language === 'kn' ? 'ಬೆಲೆ ಮಾಹಿತಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ...' : 'Loading price data...'}</p>
        </div>
      );
    }

    return (
      <div className="prices-panel" data-testid="prices-panel">
        <h3>{language === 'kn' ? '💰 ಮಂಡಿ ಬೆಲೆಗಳು' : '💰 Mandi Prices'}</h3>
        <div className="location-header">
          <h4>{mandiPrices.location} {language === 'kn' ? 'ಮಂಡಿ' : 'Mandi'}</h4>
        </div>
        
        <div className="prices-grid">
          {Object.entries(mandiPrices.prices).map(([crop, data]) => (
            <div key={crop} className="price-card" data-testid={`price-${crop}`}>
              <div className="crop-name">
                {crop === 'grapes' ? (language === 'kn' ? 'ದ್ರಾಕ್ಷಿ' : 'Grapes') : 
                 crop === 'pomegranate' ? (language === 'kn' ? 'ದಾಳಿಂಬೆ' : 'Pomegranate') : crop}
              </div>
              <div className="price">₹{data.price} {data.unit}</div>
              <div className={`trend ${data.trend}`}>
                {data.trend === 'up' ? '↗️' : data.trend === 'down' ? '↘️' : '→'} 
                {language === 'kn' ? 
                  (data.trend === 'up' ? 'ಏರಿಕೆ' : data.trend === 'down' ? 'ಇಳಿಕೆ' : 'ಸ್ಥಿರ') :
                  data.trend
                }
              </div>
              <div className="last-updated">
                {language === 'kn' ? 'ಕೊನೆಯ ಬಾರಿ ನವೀಕರಿಸಲಾಗಿದೆ' : 'Last updated'}: {data.last_updated}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Load user from localStorage on app start
  useEffect(() => {
    const savedUser = localStorage.getItem('manuk_user');
    if (savedUser) {
      const userData = JSON.parse(savedUser);
      setUser(userData);
      setLanguage(userData.preferred_language);
    }
  }, []);

  // Main App Layout
  return (
    <div className="App">
      {showAuth && <AuthForm />}
      
      <header className="app-header">
        <div className="header-content">
          <div className="logo">
            <h1>🌾 Manuk</h1>
            <p>{language === 'kn' ? 'ದ್ರಾಕ್ಷಿ ರೈತರ AI ಸಹಾಯಕ' : 'AI Assistant for Grape Farmers'}</p>
          </div>
          
          <div className="header-actions">
            {user ? (
              <>
                <div className="user-info">
                  <span>{language === 'kn' ? 'ನಮಸ್ಕಾರ' : 'Hello'}, {user.name}</span>
                  <span className="location">📍 {user.location}</span>
                  <span className={`subscription ${user.subscription_type}`}>
                    {user.subscription_type === 'premium' ? '⭐ Premium' : '🆓 Free'}
                  </span>
                </div>
                <button 
                  onClick={() => setLanguage(language === 'kn' ? 'en' : 'kn')}
                  className="language-toggle"
                  data-testid="language-toggle"
                >
                  {language === 'kn' ? 'English' : 'ಕನ್ನಡ'}
                </button>
                <button 
                  onClick={() => {
                    setUser(null);
                    setChatHistory([]);
                    localStorage.removeItem('manuk_user');
                  }}
                  className="logout-btn"
                  data-testid="logout-button"
                >
                  {language === 'kn' ? 'ಲಾಗ್ ಔಟ್' : 'Logout'}
                </button>
              </>
            ) : (
              <button 
                onClick={() => setShowAuth(true)} 
                className="login-btn"
                data-testid="login-button"
              >
                {language === 'kn' ? 'ಲಾಗಿನ್ / ನೋಂದಾಯಿಸಿ' : 'Login / Register'}
              </button>
            )}
          </div>
        </div>
      </header>

      {user ? (
        <main className="main-content">
          <nav className="tab-navigation">
            <button 
              className={activeTab === 'chat' ? 'active' : ''}
              onClick={() => setActiveTab('chat')}
              data-testid="chat-tab"
            >
              💬 {language === 'kn' ? 'ಚಾಟ್' : 'Chat'}
            </button>
            <button 
              className={activeTab === 'weather' ? 'active' : ''}
              onClick={() => setActiveTab('weather')}
              data-testid="weather-tab"
            >
              🌤️ {language === 'kn' ? 'ಹವಾಮಾನ' : 'Weather'}
            </button>
            <button 
              className={activeTab === 'prices' ? 'active' : ''}
              onClick={() => setActiveTab('prices')}
              data-testid="prices-tab"
            >
              💰 {language === 'kn' ? 'ಬೆಲೆಗಳು' : 'Prices'}
            </button>
          </nav>

          <div className="tab-content">
            {activeTab === 'chat' && <ChatInterface />}
            {activeTab === 'weather' && <WeatherPanel />}
            {activeTab === 'prices' && <PricesPanel />}
          </div>
        </main>
      ) : (
        <main className="landing-page">
          <div className="hero-section">
            <h2>{language === 'kn' ? 'ನಿಮ್ಮ ದ್ರಾಕ್ಷಿ ಕೃಷಿಯನ್ನು ಸುಧಾರಿಸಿ' : 'Improve Your Grape Farming'}</h2>
            <p>
              {language === 'kn' 
                ? 'ಹವಾಮಾನ, ಬೆಲೆಗಳು, ಮತ್ತು ಕೃಷಿ ಸಲಹೆಗಳನ್ನು ಪಡೆಯಿರಿ AI ಸಹಾಯದಿಂದ' 
                : 'Get weather, prices, and farming advice with AI assistance'}
            </p>
            
            <div className="features">
              <div className="feature">
                <h3>🌤️ {language === 'kn' ? 'ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ' : 'Weather Forecast'}</h3>
                <p>{language === 'kn' ? '7 ದಿನಗಳ ನಿಖರ ಹವಾಮಾನ ಮಾಹಿತಿ' : '7-day accurate weather information'}</p>
              </div>
              <div className="feature">
                <h3>💰 {language === 'kn' ? 'ಮಂಡಿ ಬೆಲೆಗಳು' : 'Market Prices'}</h3>
                <p>{language === 'kn' ? 'ದೈನಿಕ ಬೆಲೆ ಮಾಹಿತಿ ಮತ್ತು ಟ್ರೆಂಡ್‌ಗಳು' : 'Daily price information and trends'}</p>
              </div>
              <div className="feature">
                <h3>🌱 {language === 'kn' ? 'ಕೃಷಿ ಸಲಹೆ' : 'Farming Advice'}</h3>
                <p>{language === 'kn' ? 'AI ಚಾಲಿತ ವೈಯಕ್ತಿಕ ಸಲಹೆ' : 'AI-powered personalized advice'}</p>
              </div>
            </div>
            
            <button 
              onClick={() => setShowAuth(true)} 
              className="cta-button"
              data-testid="get-started-button"
            >
              {language === 'kn' ? 'ಪ್ರಾರಂಭಿಸಿ' : 'Get Started'}
            </button>
          </div>
        </main>
      )}

      <footer className="app-footer">
        <p>
          {language === 'kn' 
            ? '© 2024 Manuk - ವಿಜಯಪುರದ ದ್ರಾಕ್ಷಿ ರೈತರಿಗಾಗಿ' 
            : '© 2024 Manuk - For Grape Farmers of Vijayapura'}
        </p>
      </footer>
    </div>
  );
}

export default App;