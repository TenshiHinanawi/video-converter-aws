import { useState, useEffect } from 'react'
import axios from 'axios'
import { API_BASE_URL } from './config'
import './App.css'

function App() {
  const [file, setFile] = useState(null)
  const [format, setFormat] = useState('mp4')
  const [loading, setLoading] = useState(false)
  const [jobs, setJobs] = useState([])
  const [token, setToken] = useState(localStorage.getItem('token') || '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showAuth, setShowAuth] = useState(!token)
  const [isRegister, setIsRegister] = useState(false)
  const [name, setName] = useState('')

  useEffect(() => {
    if (token) {
      fetchJobs()
      const interval = setInterval(fetchJobs, 3000)
      return () => clearInterval(interval)
    }
  }, [token])

  const fetchJobs = async () => {
    try {
      const res = await axios.get(`${API_BASE_URL}/api/jobs`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setJobs(res.data.jobs || [])
    } catch (err) {
      console.error(err)
    }
  }

  const handleAuth = async (e) => {
    e.preventDefault()
    try {
      const endpoint = isRegister ? '/api/register' : '/api/login'
      const payload = isRegister 
        ? { email, password, name }
        : { email, password }
      
      const res = await axios.post(`${API_BASE_URL}${endpoint}`, payload)
      setToken(res.data.token)
      localStorage.setItem('token', res.data.token)
      setShowAuth(false)
    } catch (err) {
      alert(err.response?.data?.error || 'Authentication failed')
    }
  }

  const handleLogout = () => {
    setToken('')
    localStorage.removeItem('token')
    setShowAuth(true)
    setJobs([])
  }

  const handleUpload = (e) => setFile(e.target.files[0])

  const handleConvert = async () => {
    if (!file) return
    setLoading(true)
    const formData = new FormData()
    formData.append('video', file)
    formData.append('outputFormat', format)

    try {
      await axios.post(`${API_BASE_URL}/api/convert`, formData, {
        headers: { 
          'Content-Type': 'multipart/form-data',
          Authorization: `Bearer ${token}`
        }
      })
      setFile(null)
      const fileInput = document.querySelector('input[type="file"]')
      if (fileInput) fileInput.value = ''
      fetchJobs()
    } catch (err) {
      console.error(err)
      alert('Conversion failed: ' + (err.response?.data?.error || err.message))
    } finally {
      setLoading(false)
    }
  }

  const handleDownload = async (jobId) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/download/${jobId}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      
      if (!response.ok) throw new Error('Download failed')
      
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `video-${jobId}`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (err) {
      alert('Download failed: ' + err.message)
    }
  }

  const handleDelete = async (jobId) => {
    try {
      await axios.delete(`${API_BASE_URL}/api/jobs/${jobId}`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      fetchJobs()
    } catch (err) {
      alert('Delete failed')
    }
  }

  if (showAuth) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h1>🎬 ConvertMoko</h1>
          <p className="subtitle">Convert your videos to any format</p>
          
          <form onSubmit={handleAuth}>
            {isRegister && (
              <input
                type="text"
                placeholder="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            )}
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="submit" className="primary-btn">
              {isRegister ? 'Sign Up' : 'Sign In'}
            </button>
          </form>
          
          <p className="toggle-auth">
            {isRegister ? 'Already have an account?' : "Don't have an account?"}
            <button onClick={() => setIsRegister(!isRegister)}>
              {isRegister ? 'Sign In' : 'Sign Up'}
            </button>
          </p>
        </div>
        <footer className="footer">
          © Axioms 2025 — All Rights Reserved
        </footer>
      </div>
    )
  }

  return (
    <div className="app-container">
      <nav className="navbar">
        <h1>🎬 ConvertMoko</h1>
        <button onClick={handleLogout} className="logout-btn">Logout</button>
      </nav>

      <div className="converter-section">
        <div className="upload-card">
          <h2>Convert Your Video</h2>
          
          <div className="file-input-wrapper">
            <input 
              type="file" 
              onChange={handleUpload} 
              accept="video/*"
              id="file-input"
            />
            <label htmlFor="file-input" className="file-label">
              {file ? file.name : '📁 Choose a video file'}
            </label>
          </div>

          <div className="format-selector">
            <label>Output Format:</label>
            <select onChange={(e) => setFormat(e.target.value)} value={format}>
              <option value="mp4">MP4</option>
              <option value="webm">WebM</option>
              <option value="avi">AVI</option>
              <option value="mov">MOV</option>
              <option value="mp3">MP3 (Audio Only)</option>
            </select>
          </div>

          <button 
            onClick={handleConvert} 
            disabled={!file || loading}
            className="convert-btn"
          >
            {loading ? '⏳ Converting...' : '🚀 Convert Video'}
          </button>
        </div>
      </div>

      <div className="jobs-section">
        <h2>Your Conversions</h2>
        {jobs.length === 0 ? (
          <p className="empty-state">No conversions yet. Upload a video to get started!</p>
        ) : (
          <div className="jobs-grid">
            {jobs.map((job) => {
              let formatDisplay = 'FILE'
              if (job.outputFile && typeof job.outputFile === 'string') {
                const parts = job.outputFile.split('.')
                if (parts.length > 1) {
                  formatDisplay = parts[parts.length - 1]
                }
              }

              return (
                <div key={job._id} className="job-card">
                  <div className="job-header">
                    <span className="file-name">{job.inputFile || 'Unknown'}</span>
                    <span className={`status status-${job.status || 'pending'}`}>
                      {job.status || 'pending'}
                    </span>
                  </div>
                  
                  {job.status === 'processing' && (
                    <div className="progress-bar">
                      <div 
                        className="progress-fill" 
                        style={{ width: `${job.progress || 0}%` }}
                      />
                      <span className="progress-text">{job.progress || 0}%</span>
                    </div>
                  )}

                  {job.status === 'completed' && (
                    <button 
                      onClick={() => handleDownload(job._id)}
                      className="download-btn"
                    >
                      ⬇️ Download {formatDisplay.toUpperCase()}
                    </button>
                  )}

                  {job.status === 'failed' && (
                    <p className="error-text">Error: {job.error || 'Unknown error'}</p>
                  )}

                  <button 
                    onClick={() => handleDelete(job._id)}
                    className="delete-btn"
                  >
                    🗑️ Delete
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <footer className="footer">
        © Axioms 2025 — All Rights Reserved
      </footer>
    </div>
  )
}

export default App
