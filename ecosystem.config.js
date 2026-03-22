module.exports = {
  apps: [{
    name: 'linkedin-bot',
    script: 'dist/index.js',
    autorestart: true,
    watch: false,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production'
    }
  }]
};
