// Base classes for domain entities:
// BaseEntity <- BaseAuditEntity <- domain entities

class BaseEntity {
  constructor(row = {}) {
    Object.assign(this, row);
  }
}

class BaseAuditEntity extends BaseEntity {}

module.exports = { BaseEntity, BaseAuditEntity };
