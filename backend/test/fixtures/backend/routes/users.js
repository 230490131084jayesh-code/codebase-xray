const express = require('express');
const router = express.Router();
const User = require('../models/User');

const apiKey = "sk-hardcoded-1234567890abcd";

router.get('/', authMiddleware, function getUsers(req, res) {
  res.json({ users: [] });
});

router.get('/:id', authMiddleware, function getUser(req, res) {
  const q = 'SELECT * FROM users WHERE id = ' + req.params.id;
  res.json({ q });
});

router.post('/', authMiddleware, function createUser(req, res) {
  res.status(201).json({ created: true });
});

function authMiddleware(req, res, next) {
  next();
}

module.exports = router;
