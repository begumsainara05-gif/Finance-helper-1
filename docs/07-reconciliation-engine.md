# Reconciliation engine
Purpose: compare supported GSTR-2B and purchase-register rows and create explainable workpaper classifications. It does not decide ITC eligibility or tax treatment.

Initial candidate key: normalized supplier GSTIN + normalized invoice number. Duplicate keys on either side are never auto-paired. Unique pairs compare invoice date, taxable value and tax amount.

Categories: exact match; partial match; missing in purchase; missing in GSTR-2B; duplicate candidate. Unsupported or ambiguous rows go to needs review rather than being silently discarded.

Same inputs + same rules version/configuration must produce identical results. Store raw/normalized values, source row IDs, rule ID/version, compared fields, differences and run metadata.

Known limits: demo matcher uses a conservative key and fixed numeric tolerance. Native GST formats, credit/debit note logic, amendments, period boundaries, fuzzy matching and CA-approved rules are not implemented.
