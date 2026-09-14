import { query } from "./db.js";

/**
 * Toegangscontrole op applicatieniveau (MySQL kent geen row-level security).
 * Elke route controleert of de ingelogde helper aan deze senior gekoppeld is.
 */

export async function isHelperOf(seniorId: string, helperId: string): Promise<boolean> {
  const rows = await query(
    "select 1 from senior_helpers where senior_id = ? and helper_id = ? limit 1",
    [seniorId, helperId]
  );
  return rows.length > 0;
}

export async function isOwnerOf(seniorId: string, helperId: string): Promise<boolean> {
  const rows = await query(
    "select 1 from senior_helpers where senior_id = ? and helper_id = ? and role = 'owner' limit 1",
    [seniorId, helperId]
  );
  return rows.length > 0;
}
