# Password Reset Functionality Setup

## Overview
The password reset feature allows users to reset their password using a 6-digit verification code sent to their email address.

## Features
- ✅ 6-digit verification code generation
- ✅ Email delivery with HTML formatting
- ✅ 10-minute code expiration
- ✅ Secure password hashing
- ✅ User-friendly interface
- ✅ Form validation and error handling

## Setup Instructions

### 1. Email Configuration
Edit the `.env` file and add your Gmail credentials:

```env
EMAIL_USER=your-email@gmail.com
EMAIL_PASS=your-app-password
```

### 2. Gmail App Password Setup
To use Gmail for sending emails, you need to create an App Password:

1. Go to your Google Account settings
2. Enable 2-Factor Authentication if not already enabled
3. Go to Security → App passwords
4. Generate a new app password for "Mail"
5. Use this password in the `EMAIL_PASS` field

### 3. Alternative Email Services
You can modify the email configuration in `index.js` to use other email services:

```javascript
// For Outlook/Hotmail
const transporter = nodemailer.createTransporter({
  service: 'outlook',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// For custom SMTP
const transporter = nodemailer.createTransporter({
  host: 'smtp.your-provider.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});
```

## How It Works

### 1. User Requests Reset
- User clicks "Forgot Password?" on login page
- Enters their email address
- System generates a 6-digit code and sends it via email

### 2. Code Verification
- User enters the 6-digit code from their email
- Enters new password and confirmation
- System verifies code and updates password

### 3. Security Features
- Codes expire after 10 minutes
- Codes are single-use (deleted after successful reset)
- Passwords are hashed using bcrypt
- Email validation ensures user exists

## API Endpoints

### POST /api/request-reset
Request a password reset code.

**Body:**
```json
{
  "email": "user@example.com"
}
```

**Response:**
```json
{
  "message": "Reset code sent to your email."
}
```

### POST /api/reset-password
Reset password using verification code.

**Body:**
```json
{
  "email": "user@example.com",
  "code": "123456",
  "newPassword": "newpassword123"
}
```

**Response:**
```json
{
  "message": "Password reset successful!"
}
```

## Testing

1. Start the server: `node index.js`
2. Go to `http://localhost:3000`
3. Click "Forgot Password?"
4. Enter a registered email address
5. Check your email for the verification code
6. Enter the code and new password
7. Try logging in with the new password

## Troubleshooting

### Email Not Sending
- Check your Gmail credentials in `.env`
- Ensure 2FA is enabled and app password is correct
- Check if Gmail blocks "less secure apps"

### Code Not Working
- Codes expire after 10 minutes
- Each code can only be used once
- Make sure to enter the exact 6-digit code

### Database Issues
- Ensure your MySQL database is running
- Check that the `users` table exists with `email` and `password` columns

## Security Notes

- In production, consider using a database table for reset codes instead of in-memory storage
- Add rate limiting to prevent abuse
- Use HTTPS in production
- Consider adding CAPTCHA for additional security 