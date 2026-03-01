const { validationResult } = require("express-validator");
const pool = require("../db/pool");

const listPackages = async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM packages ORDER BY price ASC");
    return res.json({ packages: result.rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const createPackage = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { name, price, commission_amount } = req.body;
  try {
    const result = await pool.query(
      "INSERT INTO packages (name, price, commission_amount) VALUES ($1,$2,$3) RETURNING *",
      [name, price, commission_amount]
    );
    return res.status(201).json({ package: result.rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const updatePackage = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { id } = req.params;
  const { name, price, commission_amount, is_active } = req.body;
  try {
    const result = await pool.query(
      "UPDATE packages SET name=$1, price=$2, commission_amount=$3, is_active=$4, updated_at=NOW() WHERE id=$5 RETURNING *",
      [name, price, commission_amount, is_active !== undefined ? is_active : true, id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Package not found" });
    return res.json({ package: result.rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const deletePackage = async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query("DELETE FROM packages WHERE id = $1", [id]);
    return res.json({ message: "Package deleted" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

module.exports = { listPackages, createPackage, updatePackage, deletePackage };
