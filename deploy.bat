@echo off

echo ========================================

echo Deploying Envirocare CRM

echo ========================================
 
cd "D:\Application Files\email-marketing"
 
echo.

echo [1/6] Checking Git status...

git status
 
echo.

echo [2/6] Pulling latest changes from GitHub...

git pull origin main
 
if %errorlevel% neq 0 (

    echo ERROR: Git pull failed!

    pause

    exit /b 1

)
 
echo.

echo [3/6] Installing dependencies...

call npm install
 
echo.

echo [4/6] Building application...

call npm run build
 
echo.

echo [5/6] Restarting application with PM2...

pm2 restart email-marketing
 
echo.

echo [6/6] Checking application status...

pm2 status

pm2 logs  email-marketing  --lines 10
 
echo.

echo ========================================

echo Deployment completed successfully!

echo ========================================

echo.

pause

 