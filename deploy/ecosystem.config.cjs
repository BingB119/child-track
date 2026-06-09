/** PM2 配置：在 backend-node 目录执行 pm2 start ../deploy/ecosystem.config.cjs */
module.exports = {
  apps: [
    {
      name: 'childtrack-api',
      cwd: __dirname + '/../backend-node',
      script: 'src/app.js',
      instances: 1,
      autorestart: true,
      max_memory_restart: '300M',
      env: {
        NODE_ENV: 'production',
        PORT: 8080,
        HOST: '127.0.0.1',
      },
    },
  ],
};
