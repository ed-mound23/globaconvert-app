// services/emailTemplates.js
exports.welcomeTemplate = (name) => {
  return `
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="UTF-8" />
      <style>
        body {
          font-family: Arial, sans-serif;
          background-color: #f4f6f8;
          margin: 0;
          padding: 0;
        }
        .container {
          max-width: 600px;
          margin: 30px auto;
          background: #ffffff;
          border-radius: 12px;
          padding: 30px;
          box-shadow: 0 4px 12px rgba(0,0,0,0.1);
        }
        .logo {
          text-align: center;
          margin-bottom: 20px;
        }
        .logo img {
          width: 120px;
        }
        h2 {
          color: #1a73e8;
          text-align: center;
        }
        p {
          color: #333333;
          font-size: 15px;
          line-height: 1.6;
        }
        .button {
          display: block;
          width: 200px;
          margin: 25px auto;
          padding: 12px;
          text-align: center;
          background-color: #1a73e8;
          color: #ffffff !important;
          text-decoration: none;
          border-radius: 8px;
          font-weight: bold;
        }
        .footer {
          margin-top: 30px;
          font-size: 12px;
          color: #999999;
          text-align: center;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo">
          <img src="http://localhost:5000/logo.png" alt="GlobaConvert Logo" />
        </div>
        <h2>Welcome to GlobaConvert, ${name} 🎉</h2>
        <p>
          We’re excited to have you on board! With GlobaConvert, you can
          <strong>convert, spend, and transfer money globally</strong> with ease.
        </p>
        <p>
          Your account has been successfully created. Get started now and explore
          seamless currency exchange built for travelers and global citizens like you.
        </p>
        <a href="https://yourdomain.com/dashboard" class="button">Start Using GlobaConvert</a>
        <div class="footer">
          &copy; ${new Date().getFullYear()} GlobaConvert. All rights reserved.<br />
          Need help? Contact us at <a href="mailto:support@globaconvert.com">support@globaconvert.com</a>
        </div>
      </div>
    </body>
  </html>
  `;
};
