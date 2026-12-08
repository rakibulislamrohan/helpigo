
/*1. Mobile menu */
const menuBtn  = document.querySelector('.menu-btn');
const navLinks = document.querySelector('.nav-links');

menuBtn.addEventListener('click', () => {
  const isOpen = navLinks.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', isOpen);
  menuBtn.textContent = isOpen ? '✕' : '☰';
});

// লিংকে ক্লিক করলে menu বন্ধ হবে
navLinks.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => {
    navLinks.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.textContent = '☰';
  });
});

// বড় স্ক্রিনে গেলে menu রিসেট
window.addEventListener('resize', () => {
  if (window.innerWidth > 1100) {
    navLinks.classList.remove('open');
    menuBtn.textContent = '☰';
  }
});


/* ===== 2. Smooth scroll ===== */
document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', e => {
    const id = link.getAttribute('href');
    if (id.length > 1) {
      const target = document.querySelector(id);
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  });
});


/* ===== 3. Navbar shadow on scroll ===== */
const navbar = document.querySelector('.navbar');

function updateNavbarShadow() {
  navbar.style.boxShadow =
    window.scrollY > 10 ? '0 2px 12px rgba(16,42,67,.08)' : 'none';
}
window.addEventListener('scroll', updateNavbarShadow);
updateNavbarShadow();


/* ===== 4. Language toggle (English <-> বাংলা) ===== */
// [selector, [বাংলা টেক্সট, ...]]  – HTML এর ক্রম অনুযায়ী
const translations = [
  ['.nav-links a', ['সার্ভিস', 'কীভাবে কাজ করে', 'হেল্পার', 'প্রাইসিং', 'এলাকা', 'সাপোর্ট']],
  ['.nav-actions .btn', ['লগ ইন', 'সাইন আপ']],

  ['.hero h1', ['আপনার কাজ, <span>আমাদের দায়িত্ব।</span>']],
  ['.hero p', ['ঢাকায় আপনার কাজটি পোস্ট করুন, কাছের একজন যাচাইকৃত হেল্পার সেটি করে দেবেন। নিশ্চিত করার আগেই পুরো খরচ দেখতে পাবেন।']],
  ['.hero .btn-lg', ['হেল্পার বুক করুন']],
  ['.trust li', ['আইডি-যাচাইকৃত হেল্পার', 'আগে থেকেই দাম জানা', 'লাইভ টাস্ক ট্র্যাকিং']],

  ['.section-title', ['সার্ভিস বেছে নিন', 'কীভাবে কাজ করে', 'দাম বুঝুন<br>এক নজরে']],
  ['.section-sub', ['ছয় ধরনের সাহায্য, সবই আপনার কাছের কেউ করে দেবে।']],

  ['.service-card h3', ['মুদি বাজার', 'ওষুধ সংগ্রহ', 'ব্যক্তিগত শপিং', 'পার্সেল পিকআপ ও ডেলিভারি', 'দৈনন্দিন কাজ', 'জরুরি সহায়তা']],
  ['.service-card p', [
    'বাজার বা সুপারশপ থেকে প্রতিদিনের প্রয়োজনীয় জিনিস।',
    'ফার্মেসি থেকে প্রেসক্রিপশনের ওষুধ, দ্রুত।',
    'আপনার পছন্দ ও বাজেট অনুযায়ী কেনাকাটা।',
    'এক জায়গা থেকে নিয়ে আরেক জায়গায় পৌঁছে দেওয়া।',
    'লাইন, বিল পরিশোধ ও ছোটখাটো কাজ।',
    'জরুরি অনুরোধ সবচেয়ে কাছের হেল্পারের কাছে যায়।'
  ]],
  ['.book-link', Array(6).fill('এখনই বুক করুন')],

  ['.step h3', ['কাজ পোস্ট করুন', 'কাছের হেল্পাররা সাড়া দেয়', 'লাইভ ট্র্যাক করুন', 'নিশ্চিত করে পেমেন্ট করুন']],
  ['.step p', [
    'সার্ভিস বেছে পিকআপ ও ড্রপ-অফ ঠিক করুন, খরচ দেখুন।',
    'যাচাইকৃত হেল্পাররা গ্রহণ করে। আপনার পছন্দেরজনকে নিশ্চিত করুন।',
    'শপিং, পিকআপ ও ডেলিভারি ম্যাপে অনুসরণ করুন।',
    'ক্যাশ, বিকাশ বা নগদে পেমেন্ট করে হেল্পারকে রেটিং দিন।'
  ]],

  ['.checks li', [
    'রুট অনুযায়ী দূরত্ব ফি ও যাতায়াত খরচের আনুমানিক হিসাব দেওয়া হয়।',
    'প্রকৃত ভাড়া বদলাতে পারে শুধু আপনার অনুমোদনে।',
    'যাতায়াত খরচ কখনো দুইবার নেওয়া হয় না।'
  ]],
  ['.price-row span:first-child', ['কেনাকাটার খরচ', 'হেল্পার সার্ভিস ফি', 'দূরত্ব (৩ কিমি × ৳১৫)', 'যাতায়াত (রিকশা)', 'প্ল্যাটফর্ম ফি']],
  ['.price-total span:first-child', ['আনুমানিক মোট']],

  ['.cta h2', ['কাজ আছে? আমাদের হাতে দিন।']],
  ['.cta p', ['এক মিনিটে বুক করুন, অথবা হেল্পার হিসেবে সাইন আপ করে নিজের এলাকায় আয় শুরু করুন।']],
  ['.cta-actions .btn', ['হেল্পার বুক করুন', 'হেল্পার হোন']],

  ['.footer-tag', ['আপনার কাজ, আমাদের দায়িত্ব।']],
  ['.footer h4', ['সার্ভিস', 'হেল্পিগো', 'সাপোর্ট']],
  ['.footer li a', ['মুদি', 'ওষুধ', 'পার্সেল', 'কীভাবে কাজ করে', 'প্রাইসিং', 'হেল্পার', 'যোগাযোগ', 'প্রাইভেসি', 'শর্তাবলী']],
  ['.footer-bottom span', ['© ২০২৬ হেল্পিগো। ঢাকা, বাংলাদেশ।', 'ক্যাশ · বিকাশ · নগদ · অনলাইন পেমেন্ট']]
];

// প্রথমে ইংরেজি টেক্সট সংরক্ষণ করে রাখি
translations.forEach(([selector]) => {
  document.querySelectorAll(selector).forEach(el => {
    el.dataset.en = el.innerHTML;
  });
});

const langBtn = document.querySelector('.lang');
let currentLang = localStorage.getItem('lang') || 'en';

function applyLanguage(lang) {
  translations.forEach(([selector, bnList]) => {
    document.querySelectorAll(selector).forEach((el, i) => {
      if (lang === 'bn' && bnList[i] !== undefined) {
        el.innerHTML = bnList[i];
      } else {
        el.innerHTML = el.dataset.en;
      }
    });
  });
  document.documentElement.lang = lang;
  langBtn.textContent = lang === 'en' ? 'বাংলা' : 'English';
  localStorage.setItem('lang', lang);
  currentLang = lang;
}

langBtn.addEventListener('click', () => {
  applyLanguage(currentLang === 'en' ? 'bn' : 'en');
});

// আগে বাংলা বেছে থাকলে পেজ লোডে সেটাই দেখাবে
if (currentLang === 'bn') applyLanguage('bn');


/* ===== 5. Scroll reveal animation ===== */
const revealItems = document.querySelectorAll(
  '.service-card, .step, .price-card, .checks li, .cta'
);
revealItems.forEach(el => el.classList.add('reveal'));

const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('show');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.15 });

revealItems.forEach(el => observer.observe(el));