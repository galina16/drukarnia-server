require('dotenv').config();
const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const multer = require('multer');
const Stripe = require('stripe');
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const bodyParser = require('body-parser');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

// Настройка загрузки файлов
const upload = multer({ storage: multer.memoryStorage() });

// Почтовый транспорт
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS
  }
});

// =========================
// Создание сессии оплаты
// =========================
app.post("/create-checkout-session", upload.single("file"), async (req, res) => {
  try {
    const { order, email } = req.body;
    let filePath = "";

    // Если файл был прикреплён
    if (req.file) {
      const tmpPath = `./uploads/${Date.now()}_${req.file.originalname}`;
      fs.writeFileSync(tmpPath, req.file.buffer);
      filePath = tmpPath;
    }

    // Сохраняем путь к файлу и детали заказа в metadata
    const metadata = {
      order: JSON.stringify(order),
      filePath
    };

    const amount = Math.round((order.totalBrutto || 0) * 100); // grosze

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card', 'blik'], // Карта и BLIK
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'pln',
          product_data: { name: `Zamówienie — ${order.product}` },
          unit_amount: amount,
        },
        quantity: 1
      }],
      customer_email: email,
      metadata,
      success_url: `${process.env.BASE_URL}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.BASE_URL}/`
    });

    res.json({ url: session.url });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: err.message });
  }
});

// =========================
// Webhook для подтверждения оплаты
// =========================
app.post('/webhook', bodyParser.raw({type: 'application/json'}), (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.log('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const order = JSON.parse(session.metadata.order);
    const filePath = session.metadata.filePath;

    // Отправка письма
    const mailOptions = {
      from: process.env.MAIL_USER,
      to: "kramatadeusza@gmail.com",
      subject: "Nowe zamówienie – PunktXero",
      text: `
Nowe zamówienie:

Email klienta: ${session.customer_email}
Produkt: ${order.product}
Format: ${order.format}
Kolor: ${order.isColor ? 'Kolorowy' : 'Czarno-biały'}
Strony: ${order.sides === 'double' ? 'Dwustronny' : 'Jednostronny'}
Gramatura: ${order.gram}
Ilość: ${order.qty}
Odbiór: ${order.delivery}
Suma: ${order.totalBrutto} zł

PunktXero
Freta 48, 00-227 Warszawa
Godziny: pn-pt 10–19, sb-nd 10–18
      `,
      attachments: filePath ? [{ path: filePath }] : []
    };

    transporter.sendMail(mailOptions)
      .then(() => console.log('Email wysłany po płatności'))
      .catch(err => console.log('Błąd wysyłki email:', err));
  }

  res.status(200).send();
});

// =========================
// Запуск сервера
// =========================
app.listen(5000, () => console.log("Server działa na porcie 5000"));
