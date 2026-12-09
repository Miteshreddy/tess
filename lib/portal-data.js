'use strict';
// Content of the decoy "student portal" pages (it is only a look-alike shell).
const BASE = '/tessellator50';
const S = BASE + '/local/student';

const nav = [
  ['Dashboard', S + '/dashboard.php'],
  ['Assignments', S + '/assignments.php'],
  ['Completed Tasks', S + '/completedtasks.php'],
  ["Today's Titans", S + '/todays_titans.php'],
  ['Course Report', S + '/course_report.php'],
  ['Reports', S + '/reports.php'],
  ['API Reference', S + '/api.php'],
  ['Study Material', S + '/studymaterial.php'],
  ['Feedback', S + '/feedback.php']
];

const dashboard = [
  { id: 39517, title: 'DAA_U4_DP_SP_MAXSUBARRAY', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Friday, 16 October 2026, 11:22 AM' },
  { id: 39516, title: 'DAA_U4_DP_MinCostClimbingStairs(TABULATION)', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Friday, 16 October 2026, 10:42 AM' },
  { id: 39515, title: 'DAA_U4_DP_MinCostClimbingStairs(MEMOIZATION)', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Friday, 16 October 2026, 10:42 AM' },
  { id: 39502, title: 'DAA_U4_DP_ClaimbingStairs(TABULATION)', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Thursday, 15 October 2026, 3:25 PM' },
  { id: 39501, title: 'DAA_U4_DP_ClaimbingStairs(MEMOIZATION)', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Thursday, 15 October 2026, 3:25 PM' },
  { id: 39488, title: 'DAA_U4_DP_Fibonacci(TABULATION)', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Thursday, 15 October 2026, 2:40 PM' }
];
const assignments = [
  { id: 41022, title: 'Deploying the application using aws', course: 'SE-AI-C-3-1-2026-27', kind: 'ASSIGNMENT', when: 'Friday, 16 October 2026, 1:55 PM' },
  { id: 41021, title: 'Kubernetes & Nagios', course: 'SE-AI-C-3-1-2026-27', kind: 'ASSIGNMENT', when: 'Friday, 16 October 2026, 1:46 PM' },
  { id: 41007, title: 'Class-Controlled Fashion Image Generation Using cGAN', course: 'NLP-AI-C-3-1-2026-27', kind: 'ASSIGNMENT', when: 'Thursday, 15 October 2026, 10:17 AM' },
  { id: 41006, title: 'DCGAN using Fashion-MNIST', course: 'NLP-AI-C-3-1-2026-27', kind: 'ASSIGNMENT', when: 'Thursday, 15 October 2026, 10:16 AM' }
];
const completed = [
  { id: 39515, title: 'DAA_U4_DP_MinCostClimbingStairs(MEMOIZATION)', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Friday, 16 October 2026, 10:42 AM', subs: 4, grade: 100 },
  { id: 39516, title: 'DAA_U4_DP_MinCostClimbingStairs(TABULATION)', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Friday, 16 October 2026, 10:42 AM', subs: 1, grade: 100 },
  { id: 39517, title: 'DAA_U4_DP_SP_MAXSUBARRAY', course: 'DAA-AI-C-3-1-2026-27', kind: 'LAB', when: 'Friday, 16 October 2026, 11:22 AM', subs: 2, grade: 100 }
];
const courses = [
  'DAA-AI-C-3-1-2026-27', 'SE-AI-C-3-1-2026-27', 'NLP-AI-C-3-1-2026-27', 'CN-AI-C-3-1-2026-27', 'ML-AI-C-3-1-2026-27'
];
const reportCourses = ['MC-AI-C', 'AP-AI-C', 'PPS-AI-C', 'ESE-AI-C', 'BEE-AI-C', 'EWS-AI-C', 'ITWS-AI-C', 'P_Prog-1-2-AI-C-2024_25',
  'CAEG-1-2-AI-SEMESTER-END-EXAM-2024_25', 'CAEG-1-2-AI-Mid-II-2024_25', 'CAEG-1-2-AI-Mid-1-2024_25', 'CAEG-1-2-AI-C-2024_25',
  'ECS-1-2-AI-C-2024_25', 'ECS-1-2-AI-Mid-1-2024_25', 'DS-2-1-AI-C-2025_26', 'OOP-2-1-AI-C-2025_26', 'DM-2-1-AI-C-2025_26',
  'DLD-2-1-AI-C-2025_26', 'FLAT-2-2-AI-C-2025_26', 'DBMS-2-2-AI-C-2025_26', 'OS-2-2-AI-C-2025_26', 'DAA-AI-C-3-1-2026-27',
  'SE-AI-C-3-1-2026-27', 'NLP-AI-C-3-1-2026-27'];
const apis = [
  { lang: 'Java', ver: '8', url: 'https://docs.oracle.com/javase/8/docs/api/' },
  { lang: 'Python', ver: '2.X', url: 'https://docs.python.org/2/library/index.html' },
  { lang: 'PHP', ver: '4.X to 7.X', url: 'https://www.php.net/manual/en/' },
  { lang: 'C & CPP', ver: 'C++98, C++03, C++11, C++14, C++17, C++20, C++23', url: 'https://en.cppreference.com/w/' }
];
const material = {
  'DAA-AI-C-3-1-2026-27': ['Unit 1 – Introduction to Algorithms', 'Unit 2 – Divide and Conquer', 'Unit 3 – Greedy Method', 'Unit 4 – Dynamic Programming', 'Unit 5 – Backtracking & Branch and Bound'],
  'SE-AI-C-3-1-2026-27': ['Unit 1 – Software Process Models', 'Unit 2 – Requirements Engineering', 'Unit 3 – Design & Architecture', 'Unit 4 – Testing Strategies', 'Unit 5 – DevOps & Deployment'],
  'NLP-AI-C-3-1-2026-27': ['Unit 1 – Text Processing', 'Unit 2 – Language Models', 'Unit 3 – Sequence Labelling', 'Unit 4 – Transformers', 'Unit 5 – Generative Models'],
  'CN-AI-C-3-1-2026-27': ['Unit 1 – Network Models', 'Unit 2 – Data Link Layer', 'Unit 3 – Network Layer', 'Unit 4 – Transport Layer', 'Unit 5 – Application Layer'],
  'ML-AI-C-3-1-2026-27': ['Unit 1 – Foundations', 'Unit 2 – Regression & Classification', 'Unit 3 – Ensemble Methods', 'Unit 4 – Neural Networks', 'Unit 5 – Unsupervised Learning']
};

// Deterministic fake leaderboard rows (purely cosmetic).
const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Sai', 'Rohan', 'Karthik', 'Ananya', 'Diya', 'Ishaan', 'Nikhil', 'Pranav', 'Sneha', 'Harsha', 'Varun', 'Meghana', 'Tarun', 'Lakshmi', 'Rahul', 'Teja', 'Manoj'];
const LAST = ['Reddy', 'Sharma', 'Kumar', 'Rao', 'Naidu', 'Varma', 'Gupta', 'Patel', 'Yadav', 'Chary'];
function board(seed, minutes) {
  let s = 0; for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const rows = [];
  for (let i = 0; i < 18; i++) {
    const att = 10 - Math.floor(rnd() * 3), tot = 10;
    const score = Math.round((att / tot) * 100 - Math.floor(rnd() * 8));
    rows.push({ ht: '24BD1A66' + String(10 + Math.floor(rnd() * 89)).padStart(2, '0'),
      name: (FIRST[Math.floor(rnd() * FIRST.length)] + ' ' + LAST[Math.floor(rnd() * LAST.length)]).toUpperCase(),
      sec: ['AIML-A', 'AIML-B', 'AIML-C'][Math.floor(rnd() * 3)], subs: 8 + Math.floor(rnd() * 40),
      time: minutes ? Math.round(120 + rnd() * 900) : (2 + rnd() * 18).toFixed(1), att, tot, score });
  }
  rows.sort((a, b) => b.score - a.score || a.time - b.time);
  rows.forEach((r, i) => { r.rank = i + 1; r.pct = Math.round(100 - (i / rows.length) * 100); });
  return rows;
}

module.exports = { BASE, S, nav, dashboard, assignments, completed, courses, reportCourses, apis, material, board };
