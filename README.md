# BUDGET-TRACKER
Student version of a web-based budget tracker for managing personal income and expenses.
# 💰 Vault Budget Tracker

![image_alt](https://github.com/joshuaarao42-arch/BUDGET-TRACKER/blob/55273f16f103be92258fee572e8843857e5bb921/Screenshot%202026-07-28%20160156.png)

Vault Budget Tracker is a modern web application that helps users manage their personal finances by tracking income, expenses, and account balances through a clean and intuitive interface.

## Features

- 🔐 User authentication
- 💵 Income tracking
- 💸 Expense tracking
- 📊 Balance calculation
- 📱 Responsive interface
- ⚡ Fast and lightweight

![image_alt](https://github.com/joshuaarao42-arch/BUDGET-TRACKER/blob/44a7a2925f27c220d8dd8fb39b62abeb1f6c77a3/Screenshot%202026-07-28%20191401.png)
![image_alt](https://github.com/joshuaarao42-arch/BUDGET-TRACKER/blob/4a8cc438ee939c6f839a354cad28734d0bdfa35d/Screenshot%202026-07-28%20160350.png)
![image_alt](https://github.com/joshuaarao42-arch/BUDGET-TRACKER/blob/0a6a1e0c3c5b2dd19033ed33f9e34f4290a9f34f/Screenshot%202026-07-28%20160412.png)
![image_alt](https://github.com/joshuaarao42-arch/BUDGET-TRACKER/blob/f22f3de2b08fbe10165f60cb19c83bf1f26b3e86/Screenshot%202026-07-28%20160431.png)
![image_alt](https://github.com/joshuaarao42-arch/BUDGET-TRACKER/blob/1e09f414d5112356bc6f105a1779c5249f81fa0c/Screenshot%202026-07-28%20160452.png)

## Technologies Used

### Frontend
- HTML5
- CSS3
- JavaScript

### Backend
- Node.js
- Express.js
- JWT Authentication
- bcrypt.js

## Installation

Clone the repository:

```bash
git clone https://github.com/yourusername/vault-budget-tracker.git
```

Install dependencies:

```bash
npm install
```

Set `JWT_SECRET` to a long random text of your own (it signs logins), then start the server:

```bash
JWT_SECRET=your-own-long-random-text npm start
```

On Windows PowerShell: `$env:JWT_SECRET="your-own-long-random-text"; npm start`

Open http://localhost:3000 in your browser. Your data is saved in `data.json`.

Run the tests with `npm test`.

## Deploying to Netlify

`netlify.toml` has the build settings. The page is published from `dist`, the API runs as Netlify Functions, and accounts and records are kept in Netlify Blobs.

1. Connect the Netlify site to this repository (a site made by dragging in a folder cannot run the API).
2. In Netlify, open **Project configuration → Environment variables** and add `JWT_SECRET` with a long random value. Never commit it.
3. Deploy again, then open `/api/health` on the site. It should show `{"status":"ok"}`.

Deploy previews start with empty data and never touch the live accounts.

## Project Structure

```
├── index.html
├── style.css
├── script.js
├── server.js              # runs the app on your computer
├── app.js                 # the API
├── auth.js
├── db.js                  # saves to data.json
├── netlify.toml
├── netlify/               # runs the same API on Netlify
├── tests/
├── package.json
```

## Future Improvements

- Database integration
- Budget categories
- Monthly reports
- Charts and analytics
- Export to PDF/Excel
- Dark mode
- Mobile app version

## Author

**Joshua Arao**

BS Computer Science Student  
University of Science and Technology of Southern Philippines (USTP)

## License

This project is licensed under the MIT License.
