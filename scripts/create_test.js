require('dotenv').config();

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'murotaliM51A';

(async () => {
  try {
    const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ADMIN_USER, password: ADMIN_PASS })
    });
    const login = await loginRes.json();
    if (!loginRes.ok) throw new Error(login.error || 'Admin login failed');

    const payload = {
      title: 'Demo Test',
      timeLimitSeconds: 30,
      shuffleOptions: true,
      status: 'published',
      questions: [
        {
          question: '1+1 necha?',
          options: ['1', '2', '3'],
          correct: [1],
          explanation: 'Oddiy arifmetika.'
        }
      ]
    };

    const res = await fetch(`${BASE_URL}/api/tests`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${login.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Create test failed');
    console.log(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
