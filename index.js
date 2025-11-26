import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';
import Stripe from 'stripe';

dotenv.config();

const app = express();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Настройка CORS
app.use(cors());
app.use(express.json());

// Настройка multer для загрузки файлов
const upload = multer({ dest: 'uploads/' });

// Простой маршрут для теста
app.get('/', (req, res) => {
  res.send('Server działa!');
});

// Checkout route
app.post('/api/checkout', upload.single('file'), async (req, res) => {
  try {
    const { customerEmail, orderJson } = req.body;
    const order = JSON.parse(orderJson || '{}');
    const amount = Math.round((order.totalBrutto || 0) * 100);

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'pln',
            product_data: { name: `Zamówienie — ${order.product || 'druk'}` },
            unit_amount: amount,
          },
          quantity: 1,
        },
      ],
      customer_email: customerEmail,
      success_url: `${process.env.BASE_URL}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.BASE_URL}/cancel`,
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server działa na porcie ${PORT}`));
