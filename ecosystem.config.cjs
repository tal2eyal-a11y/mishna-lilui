module.exports = {
  apps: [{
    name: 'mishna-lilui',
    script: './app/server.js',
    instances: 1,
    exec_mode: 'fork',
    env: {
      PORT: process.env.PORT || 8788,
      NODE_ENV: 'production'
    }
  }]
};
