import { useState, useEffect } from 'react';
import axios from 'axios';
import '@/App.css';
import { Search, X, LogOut, Trash2 } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const Dashboard = ({ onLogout }) => {
  const [url, setUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [savedLinks, setSavedLinks] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const token = localStorage.getItem('token');
  const email = localStorage.getItem('email');

  const axiosConfig = {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };

  useEffect(() => {
    fetchLinks();
  }, [searchQuery, selectedTag, selectedCategory]);

  const fetchLinks = async () => {
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append('search', searchQuery);
      if (selectedTag) params.append('tag', selectedTag);
      if (selectedCategory) params.append('category', selectedCategory);

      const response = await axios.get(`${API}/links?${params.toString()}`, axiosConfig);
      setSavedLinks(response.data);
    } catch (err) {
      console.error('Error fetching links:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async () => {
    if (!url.trim()) {
      setError('Please enter an Instagram URL');
      return;
    }

    setError('');
    setSuccess('');
    setAnalyzing(true);

    try {
      // Analyze
      const analysisResponse = await axios.post(
        `${API}/analyze`,
        { url },
        axiosConfig
      );

      const analysis = analysisResponse.data;

      // Save
      await axios.post(
        `${API}/links`,
        {
          url,
          summary: analysis.summary,
          tags: analysis.tags,
          category: analysis.category,
          confidence: analysis.confidence,
        },
        axiosConfig
      );

      setSuccess('Link analyzed and saved successfully!');
      setUrl('');
      fetchLinks();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to analyze link');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDeleteLink = async (linkId) => {
    try {
      await axios.delete(`${API}/links/${linkId}`, axiosConfig);
      fetchLinks();
    } catch (err) {
      setError('Failed to delete link');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('email');
    onLogout();
  };

  // Extract all unique tags and categories
  const allTags = [...new Set(savedLinks.flatMap((link) => link.tags))];
  const allCategories = [...new Set(savedLinks.map((link) => link.category))];

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="border-b-2 border-black p-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="font-heading text-4xl font-bold uppercase tracking-tighter leading-none">
              Instagram Archive
            </h1>
            <p className="font-mono text-xs uppercase tracking-widest mt-1">
              {email}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="brutalist-button flex items-center gap-2"
            data-testid="logout-button"
          >
            <LogOut size={16} />
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-8">
        {/* Analyze Section */}
        <section className="mb-12">
          <h2 className="font-heading text-2xl font-bold uppercase tracking-tight mb-6">
            Analyze New Link
          </h2>

          {error && (
            <div className="brutalist-card bg-white mb-6" data-testid="error-alert">
              <div className="flex items-start justify-between">
                <p className="font-mono text-sm uppercase">{error}</p>
                <button onClick={() => setError('')}>
                  <X size={16} />
                </button>
              </div>
            </div>
          )}

          {success && (
            <div className="brutalist-card bg-black text-white mb-6" data-testid="success-alert">
              <div className="flex items-start justify-between">
                <p className="font-mono text-sm uppercase">{success}</p>
                <button onClick={() => setSuccess('')}>
                  <X size={16} className="text-white" />
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-4">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.instagram.com/p/..."
              className="brutalist-input flex-1 text-lg h-16"
              data-testid="url-input"
            />
            <button
              onClick={handleAnalyze}
              disabled={analyzing}
              className="brutalist-button brutalist-button-primary h-16 px-12"
              data-testid="analyze-button"
            >
              {analyzing ? 'Analyzing...' : 'Analyze'}
            </button>
          </div>
        </section>

        {/* Search & Filter Section */}
        <section className="mb-12">
          <div className="border-2 border-black p-6">
            <div className="flex flex-col lg:flex-row gap-4">
              {/* Search */}
              <div className="flex-1">
                <label className="block font-mono text-xs uppercase tracking-widest mb-2">
                  Search
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search summaries and tags..."
                    className="brutalist-input w-full text-xl h-16 pl-14"
                    data-testid="search-input"
                  />
                  <Search
                    size={24}
                    className="absolute left-4 top-1/2 -translate-y-1/2"
                  />
                </div>
              </div>

              {/* Category Filter */}
              <div className="lg:w-64">
                <label className="block font-mono text-xs uppercase tracking-widest mb-2">
                  Category
                </label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="brutalist-input w-full h-16"
                  data-testid="category-filter"
                >
                  <option value="">All Categories</option>
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Tag Pills */}
            {allTags.length > 0 && (
              <div className="mt-6">
                <label className="block font-mono text-xs uppercase tracking-widest mb-3">
                  Filter by Tag
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setSelectedTag('')}
                    className={`border-2 border-black px-3 py-1 font-mono text-xs font-bold uppercase transition-all ${
                      selectedTag === ''
                        ? 'bg-black text-white'
                        : 'bg-white text-black hover:bg-black hover:text-white'
                    }`}
                    data-testid="tag-filter-all"
                  >
                    All
                  </button>
                  {allTags.slice(0, 20).map((tag) => (
                    <button
                      key={tag}
                      onClick={() => setSelectedTag(tag)}
                      className={`border-2 border-black px-3 py-1 font-mono text-xs font-bold uppercase transition-all ${
                        selectedTag === tag
                          ? 'bg-black text-white'
                          : 'bg-white text-black hover:bg-black hover:text-white'
                      }`}
                      data-testid={`tag-filter-${tag}`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Saved Links Grid */}
        <section>
          <h2 className="font-heading text-2xl font-bold uppercase tracking-tight mb-6">
            Saved Links ({savedLinks.length})
          </h2>

          {loading ? (
            <div className="border-2 border-black p-12 text-center">
              <p className="font-mono text-xl uppercase">Loading...</p>
            </div>
          ) : savedLinks.length === 0 ? (
            <div className="border-2 border-black p-12 text-center" data-testid="empty-state">
              <p className="font-mono text-xl uppercase mb-2">No Links Yet</p>
              <p className="font-mono text-sm">Paste an Instagram URL above to get started</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8" data-testid="links-grid">
              {savedLinks.map((link) => (
                <div
                  key={link.id}
                  className="brutalist-card relative"
                  data-testid={`link-card-${link.id}`}
                >
                  {/* Delete button */}
                  <button
                    onClick={() => handleDeleteLink(link.id)}
                    className="absolute top-4 right-4 border-2 border-black p-2 bg-white hover:bg-black hover:text-white transition-all"
                    data-testid={`delete-button-${link.id}`}
                  >
                    <Trash2 size={16} />
                  </button>

                  {/* Category Badge */}
                  <div className="mb-4">
                    <span className="border-2 border-black bg-black text-white px-3 py-1 font-mono text-xs font-bold uppercase inline-block">
                      {link.category}
                    </span>
                  </div>

                  {/* Summary */}
                  <p className="font-mono text-sm mb-4 leading-relaxed">
                    {link.summary}
                  </p>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-2 mb-4">
                    {link.tags.map((tag, idx) => (
                      <span
                        key={idx}
                        className="border-2 border-black bg-white px-2 py-1 font-mono text-xs uppercase"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {/* Confidence Bar */}
                  <div className="mb-4">
                    <p className="font-mono text-xs uppercase tracking-widest mb-2">
                      Confidence: {link.confidence}
                    </p>
                    <div className="border-2 border-black h-4 bg-white">
                      <div
                        className="bg-black h-full"
                        style={{
                          width:
                            link.confidence === 'high'
                              ? '100%'
                              : link.confidence === 'medium'
                              ? '66%'
                              : '33%',
                        }}
                      />
                    </div>
                  </div>

                  {/* URL */}
                  <a
                    href={link.original_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-xs underline break-all hover:bg-black hover:text-white p-1 inline-block"
                  >
                    View Original
                  </a>

                  {/* Date */}
                  <p className="font-mono text-xs mt-4 text-black/60">
                    {new Date(link.created_at).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default Dashboard;