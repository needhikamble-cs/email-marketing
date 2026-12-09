// PM2 settings. Keep instances at 1: send progress and the bounce checker live in this one process.
module.exports = {
  apps: [
    {
      name: 'envirocare-campaigns',
      script: 'node_modules/next/dist/bin/next',
      args: 'start',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '1G',
      env: { NODE_ENV: 'production' },
    },
  ],
}
