const express = require('express');
const router = express.Router();
const Exchange = require('../models/Exchange');
const User = require('../models/User');
const { auth } = require('../middleware/auth');

// POST /api/reviews/:exchangeId - Submit review
router.post('/:exchangeId', auth, async (req, res) => {
  try {
    const numericRating = Number(req.body.rating);
    const { review } = req.body;
    if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5)
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });

    const exchange = await Exchange.findById(req.params.exchangeId).populate('book');
    if (!exchange || exchange.status !== 'completed')
      return res.status(400).json({ message: 'Cannot review this exchange' });

    let reviewedUserId;
    if (exchange.buyer.toString() === req.userId.toString()) {
      if (exchange.sellerRating != null)
        return res.status(400).json({ message: 'You have already reviewed this exchange' });
      exchange.sellerRating = numericRating;
      exchange.sellerReview = review;
      reviewedUserId = exchange.seller;
    } else if (exchange.seller.toString() === req.userId.toString()) {
      if (exchange.buyerRating != null)
        return res.status(400).json({ message: 'You have already reviewed this exchange' });
      exchange.buyerRating = numericRating;
      exchange.buyerReview = review;
      reviewedUserId = exchange.buyer;
    } else {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await exchange.save();

    // Update user's avg rating
    const user = await User.findById(reviewedUserId);
    const newCount = user.stats.reviewCount + 1;
    const newRating = ((user.stats.rating * user.stats.reviewCount) + numericRating) / newCount;
    user.stats.rating = Math.round(newRating * 10) / 10;
    user.stats.reviewCount = newCount;
    await user.save();

    res.json({ message: 'Review submitted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
