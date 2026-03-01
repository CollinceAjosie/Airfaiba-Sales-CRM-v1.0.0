const { validationResult } = require("express-validator");
const pool = require("../db/pool");

const listStages = async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM lead_stages ORDER BY sort_order ASC"
    );
    return res.json({ stages: result.rows });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const createStage = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { name, color, sort_order, is_conversion, is_loss } = req.body;

  try {
    /* Only one conversion stage and one loss stage allowed at a time */
    if (is_conversion) {
      await pool.query("UPDATE lead_stages SET is_conversion = false");
    }
    if (is_loss) {
      await pool.query("UPDATE lead_stages SET is_loss = false");
    }

    const result = await pool.query(
      "INSERT INTO lead_stages (name, color, sort_order, is_conversion, is_loss) VALUES ($1,$2,$3,$4,$5) RETURNING *",
      [name, color || "#6366f1", sort_order || 0, is_conversion || false, is_loss || false]
    );
    return res.status(201).json({ stage: result.rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const updateStage = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  const { id } = req.params;
  const { name, color, sort_order, is_conversion, is_loss, is_active } = req.body;

  try {
    /* Enforce only one conversion stage and one loss stage */
    if (is_conversion) {
      await pool.query("UPDATE lead_stages SET is_conversion = false WHERE id != $1", [id]);
    }
    if (is_loss) {
      await pool.query("UPDATE lead_stages SET is_loss = false WHERE id != $1", [id]);
    }

    const result = await pool.query(
      `UPDATE lead_stages SET name=$1, color=$2, sort_order=$3, is_conversion=$4, is_loss=$5, is_active=$6, updated_at=NOW()
       WHERE id=$7 RETURNING *`,
      [name, color || "#6366f1", sort_order, is_conversion || false, is_loss || false, is_active !== undefined ? is_active : true, id]
    );

    if (!result.rows[0]) return res.status(404).json({ error: "Stage not found" });
    return res.json({ stage: result.rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

const reorderStages = async (req, res) => {
  const { order } = req.body; // array of {id, sort_order}
  if (!Array.isArray(order)) return res.status(400).json({ error: "Invalid order" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const item of order) {
      await client.query("UPDATE lead_stages SET sort_order=$1 WHERE id=$2", [
        item.sort_order,
        item.id,
      ]);
    }
    await client.query("COMMIT");
    return res.json({ message: "Reordered" });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  } finally {
    client.release();
  }
};

const deleteStage = async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query("DELETE FROM lead_stages WHERE id = $1", [id]);
    return res.json({ message: "Stage deleted" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }
};

module.exports = { listStages, createStage, updateStage, reorderStages, deleteStage };
