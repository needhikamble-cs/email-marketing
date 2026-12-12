module.exports = {
  apps: [{
    name: "email-marketing",
    script: "node_modules/next/dist/bin/next",
    args: "start -p 4040",
    cwd: "./",
    instances: 1,
    exec_mode: "fork",
    env: {
      NODE_ENV: "production",
      PORT:4040
    }
  }]
}