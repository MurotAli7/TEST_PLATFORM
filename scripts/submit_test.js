require('dotenv').config();

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

(async () => {
  try {
    const testsRes = await fetch(`${BASE_URL}/api/tests`);
    const testsData = await testsRes.json();
    if (!testsRes.ok) throw new Error(testsData.error || 'Could not load public tests');

    const test = (testsData.tests || [])[0];
    if (!test) throw new Error('No published tests found. Run npm run seed:demo first.');

    const detailRes = await fetch(`${BASE_URL}/api/tests/${test.id}`);
    const detail = await detailRes.json();
    if (!detailRes.ok) throw new Error(detail.error || 'Could not load test');

    const answers = {};
    (detail.test.questions || []).forEach((question, index) => {
      const answerIndex = (question.options || []).findIndex(option => String(option).trim() === '2');
      answers[index] = [answerIndex >= 0 ? answerIndex : 0];
    });

    const res = await fetch(`${BASE_URL}/api/tests/${test.id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: 'Demo User', answers })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Submit failed');
    console.log(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
