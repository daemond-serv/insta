import { useState } from 'react';
import axios from 'axios';
import '@/App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const Login = ({ onLogin }) => {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login';
      const response = await axios.post(`${API}${endpoint}`, {
        email,
        password,
      });

      localStorage.setItem('token', response.data.token);
      localStorage.setItem('email', response.data.email);
      onLogin();
    } catch (err) {
      setError(err.response?.data?.detail || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex">
      {/* Left side - Hero */}
      <div className="hidden lg:flex lg:w-1/2 relative border-r-2 border-black">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'url(https://images.unsplash.com/photo-1657978681629-3a71f858ea51?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NDQ2NDF8MHwxfHNlYXJjaHwxfHxicnV0YWxpc3QlMjBhcmNoaXRlY3R1cmUlMjBjb25jcmV0ZXxlbnwwfHx8YmxhY2tfYW5kX3doaXRlfDE3Njg3OTAwMDN8MA&ixlib=rb-4.1.0&q=85)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: 'grayscale(100%) contrast(1.2)',
          }}
        />
        <div className="absolute inset-0 bg-black/20" />
        <div className="relative z-10 flex flex-col justify-end p-12">
          <h1 className="font-heading text-6xl font-bold uppercase tracking-tighter text-white leading-none">
            Instagram
            <br />
            Archive
          </h1>
          <p className="font-mono text-white mt-4 text-sm uppercase tracking-widest">
            Never lose a saved post again
          </p>
        </div>
      </div>

      {/* Right side - Form */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-md">
          <h2 className="font-heading text-4xl font-bold uppercase tracking-tight mb-2">
            {isRegister ? 'Register' : 'Login'}
          </h2>
          <p className="font-mono text-xs uppercase tracking-widest mb-8">
            {isRegister ? 'Create new account' : 'Access your archive'}
          </p>

          {error && (
            <div
              className="brutalist-card bg-white mb-6"
              data-testid="error-message"
            >
              <p className="font-mono text-sm uppercase">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label className="block font-mono text-xs uppercase tracking-widest mb-2">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="brutalist-input w-full"
                placeholder="user@gmail.com"
                data-testid="email-input"
              />
              <p className="font-mono text-xs mt-2 text-black/60">
                Only gmail.com, googlemail.com, outlook.com, hotmail.com
              </p>
            </div>

            <div>
              <label className="block font-mono text-xs uppercase tracking-widest mb-2">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="brutalist-input w-full"
                placeholder="Enter password"
                data-testid="password-input"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="brutalist-button brutalist-button-primary w-full"
              data-testid="submit-button"
            >
              {loading ? 'Please wait...' : isRegister ? 'Register' : 'Login'}
            </button>
          </form>

          <div className="mt-8 text-center">
            <button
              onClick={() => {
                setIsRegister(!isRegister);
                setError('');
              }}
              className="font-mono text-sm uppercase underline"
              data-testid="toggle-auth-mode"
            >
              {isRegister
                ? 'Already have an account? Login'
                : "Don't have an account? Register"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;