require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const multer = require('multer');
const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = 4000; 

app.use(cors());
app.use(express.json());
app.use('/downloads', express.static('downloads'));

['uploads', 'downloads'].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/video-converter')
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => console.error('❌ MongoDB error:', err));

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  name: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

userSchema.pre('save', async function(next) {
  if (this.isModified('password')) {
    this.password = await bcrypt.hash(this.password, 10);
  }
  next();
});

const User = mongoose.model('User', userSchema);

const jobSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  inputFile: String,
  outputFile: String,
  status: { type: String, default: 'pending' },
  progress: { type: Number, default: 0 },
  error: String,
  createdAt: { type: Date, default: Date.now }
});

const Job = mongoose.model('Job', jobSchema);

const auth = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    if (!token) throw new Error();

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    const user = await User.findById(decoded.userId);
    if (!user) throw new Error();

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Please authenticate' });
  }
};

const storage = multer.diskStorage({
  destination: 'uploads/',
  filename: (req, file, cb) => {
    const uniqueName = uuidv4() + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 500 * 1024 * 1024 }
});

app.post('/api/register', async (req, res) => {
  try {
    const { email, password, name } = req.body;
    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ error: 'Email already exists' });

    const user = new User({ email, password, name });
    await user.save();

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || 'your-secret-key');
    res.json({ token, user: { id: user._id, email: user.email, name: user.name } });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || 'your-secret-key');
    res.json({ token, user: { id: user._id, email: user.email, name: user.name } });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/convert', auth, upload.single('video'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { outputFormat = 'mp4' } = req.body;
    const inputPath = req.file.path;
    const outputFilename = `${uuidv4()}.${outputFormat}`;
    const outputPath = path.join('downloads', outputFilename);

    const job = new Job({
      userId: req.user._id,
      inputFile: req.file.filename,
      outputFile: outputFilename,
      status: 'processing'
    });
    await job.save();

    let lastProgress = 0;

    let command = ffmpeg(inputPath);
    
    if (outputFormat === 'mp3') {
      command
        .noVideo()
        .audioCodec('libmp3lame')
        .audioBitrate('192k')
        .format('mp3');
    } else if (outputFormat === 'webm') {
      command
        .videoCodec('libvpx')
        .audioCodec('libvorbis')
        .outputOptions(['-crf 30', '-threads 0'])
        .format('webm');
    } else if (outputFormat === 'avi') {
      command
        .videoCodec('mpeg4')
        .audioCodec('libmp3lame')
        .outputOptions(['-threads 0'])
        .format('avi');
    } else if (outputFormat === 'mov') {
      command
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions(['-preset ultrafast', '-threads 0', '-crf 28'])
        .format('mov');
    } else {
      command
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions(['-preset ultrafast', '-threads 0', '-crf 28'])
        .format('mp4');
    }

    command
      .on('progress', async (progress) => {
        if (progress.percent && Math.floor(progress.percent) - lastProgress >= 5) {
          lastProgress = Math.floor(progress.percent);
          job.progress = lastProgress;
          await job.save();
        }
      })
      .on('end', async () => {
        job.status = 'completed';
        job.progress = 100;
        await job.save();
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
      })
      .on('error', async (err) => {
        job.status = 'failed';
        job.error = err.message;
        await job.save();
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
      })
      .save(outputPath);

    res.json({
      message: 'Conversion started',
      jobId: job._id
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/jobs', auth, async (req, res) => {
  try {
    const jobs = await Job.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({ jobs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/jobs/:id', auth, async (req, res) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, userId: req.user._id });
    if (!job) return res.status(404).json({ error: 'Job not found' });
    res.json({ job });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/jobs/:id', auth, async (req, res) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, userId: req.user._id });
    if (!job) return res.status(404).json({ error: 'Job not found' });

    const inputPath = path.join('uploads', job.inputFile);
    const outputPath = path.join('downloads', job.outputFile);

    if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);

    await job.deleteOne();
    res.json({ message: 'Job deleted' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/download/:jobId', auth, async (req, res) => {
  try {
    const job = await Job.findOne({ _id: req.params.jobId, userId: req.user._id });
    if (!job) return res.status(404).json({ error: 'Job not found' });
    if (job.status !== 'completed') return res.status(400).json({ error: 'Job not completed' });
    
    const filePath = path.join(__dirname, 'downloads', job.outputFile);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found' });
    
    res.download(filePath, job.outputFile, (err) => {
      if (err) {
        console.error('Download error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to download file' });
        }
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
