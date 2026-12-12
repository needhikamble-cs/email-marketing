module.exports = {
  apps: [{
    name: "envirocare-crm",
    script: "node_modules/next/dist/bin/next",
    args: "start -p 7767",
    cwd: "./",
    instances: 1,
    exec_mode: "fork",
    env: {
      NODE_ENV: "production",
      PORT: 7767
    }
  }]
}