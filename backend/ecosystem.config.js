module.exports = {
  apps: [{
    name: 'video-backend',
    script: './server.js',
    cwd: '/home/ubuntu/video-converter/backend',
    env: {
      NODE_ENV: 'production',
      PORT: 4000,
      MONGODB_URI: 'mongodb://localhost:27017/video-converter',
      JWT_SECRET: 'paldoboss123'
    }
  }]
};
