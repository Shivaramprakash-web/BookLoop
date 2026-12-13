const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Book = require('../models/Book');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const upload = require('../middleware/upload');

// GET /api/books - Browse all books
router.get('/', async (req, res) => {
  try {
    const { category, condition, status, search, sort, page = 1, limit = 12, seller } = req.query;
    const query = {};
    if (category) query.category = category;
    if (condition) query.condition = condition;
    if (status) query.status = status; else query.status = 'available';
    if (seller) query.seller = mongoose.Types.ObjectId.isValid(seller) ? new mongoose.Types.ObjectId(seller) : seller;
    if (search) query.$text = { $search: search };

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.max(1, Math.min(50, parseInt(limit, 10) || 12));
    const skip = (parsedPage - 1) * parsedLimit;

    if (sort === 'liked') {
      const [aggBooks, total] = await Promise.all([
        Book.aggregate([
          { $match: query },
          { $addFields: { likesCount: { $size: { $ifNull: ['$likes', []] } } } },
          { $sort: { likesCount: -1, createdAt: -1 } },
          { $skip: skip },
          { $limit: parsedLimit }
        ]),
        Book.countDocuments(query)
      ]);
      const books = await Book.populate(aggBooks, { path: 'seller', select: 'name avatar stats.rating location' });
      return res.json({ books, total, pages: Math.ceil(total / parsedLimit), page: parsedPage });
    }

    let sortObj = { createdAt: -1 };
    if (sort === 'popular') sortObj = { views: -1 };
    if (sort === 'credits') sortObj = { creditValue: 1 };

    const [books, total] = await Promise.all([
      Book.find(query).sort(sortObj).skip(skip).limit(parsedLimit)
        .populate('seller', 'name avatar stats.rating location'),
      Book.countDocuments(query)
    ]);

    res.json({ books, total, pages: Math.ceil(total / parsedLimit), page: parsedPage });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/books/featured
router.get('/featured', async (req, res) => {
  try {
    const books = await Book.find({ featured: true, status: 'available' })
      .limit(6).populate('seller', 'name avatar');
    res.json(books);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/books/:id
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: 'Book not found' });
    }
    const book = await Book.findByIdAndUpdate(
      req.params.id,
      { $inc: { views: 1 } },
      { new: true }
    ).populate('seller', 'name avatar bio location stats createdAt');
    if (!book) return res.status(404).json({ message: 'Book not found' });
    res.json(book);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/books - Create book listing
router.post('/', auth, upload.array('images', 5), async (req, res) => {
  try {
    const { title, author, description, category, condition, isbn, language,
            publishedYear, pages, exchangeType, creditValue, wantedGenres, wantedBooks, tags } = req.body;

    const images = req.files?.map(f => `/uploads/${f.filename}`) || [];

    const book = await Book.create({
      title, author, description, category, condition, isbn, language,
      publishedYear: publishedYear ? parseInt(publishedYear) : undefined,
      pages: pages ? parseInt(pages) : undefined,
      exchangeType, creditValue: parseInt(creditValue) || 20,
      wantedGenres: wantedGenres ? JSON.parse(wantedGenres) : [],
      wantedBooks, tags: tags ? JSON.parse(tags) : [],
      images, seller: req.userId
    });

    await User.findByIdAndUpdate(req.userId, { $inc: { 'stats.booksListed': 1 } });

    res.status(201).json(book);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PUT /api/books/:id
router.put('/:id', auth, upload.array('images', 5), async (req, res) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) return res.status(404).json({ message: 'Book not found' });
    if (book.seller.toString() !== req.userId.toString())
      return res.status(403).json({ message: 'Not authorized' });

    const newImages = req.files?.map(f => `/uploads/${f.filename}`) || [];
    const existingImages = req.body.existingImages ? JSON.parse(req.body.existingImages) : book.images;

    const {
      title, author, description, category, condition, isbn, language,
      publishedYear, pages, exchangeType, creditValue, wantedGenres, wantedBooks, tags, status
    } = req.body;

    const updates = { images: [...existingImages, ...newImages] };
    if (title !== undefined) updates.title = title;
    if (author !== undefined) updates.author = author;
    if (description !== undefined) updates.description = description;
    if (category !== undefined) updates.category = category;
    if (condition !== undefined) updates.condition = condition;
    if (isbn !== undefined) updates.isbn = isbn;
    if (language !== undefined) updates.language = language;
    if (publishedYear !== undefined) updates.publishedYear = publishedYear ? parseInt(publishedYear, 10) : undefined;
    if (pages !== undefined) updates.pages = pages ? parseInt(pages, 10) : undefined;
    if (exchangeType !== undefined) updates.exchangeType = exchangeType;
    if (creditValue !== undefined) updates.creditValue = parseInt(creditValue, 10) || 20;
    if (wantedBooks !== undefined) updates.wantedBooks = wantedBooks;
    if (status !== undefined) updates.status = status;
    if (wantedGenres !== undefined) {
      updates.wantedGenres = typeof wantedGenres === 'string' ? JSON.parse(wantedGenres) : wantedGenres;
    }
    if (tags !== undefined) {
      updates.tags = typeof tags === 'string' ? JSON.parse(tags) : tags;
    }

    const updated = await Book.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/books/:id
router.delete('/:id', auth, async (req, res) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) return res.status(404).json({ message: 'Book not found' });
    if (book.seller.toString() !== req.userId.toString())
      return res.status(403).json({ message: 'Not authorized' });
    await book.deleteOne();
    await User.updateOne(
      { _id: req.userId, 'stats.booksListed': { $gt: 0 } },
      { $inc: { 'stats.booksListed': -1 } }
    );
    res.json({ message: 'Book deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/books/:id/like
router.post('/:id/like', auth, async (req, res) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) return res.status(404).json({ message: 'Book not found' });
    const liked = book.likes.includes(req.userId);
    if (liked) book.likes.pull(req.userId);
    else book.likes.push(req.userId);
    await book.save();
    res.json({ liked: !liked, likeCount: book.likes.length });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
