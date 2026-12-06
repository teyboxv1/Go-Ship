/* Unfamiliar-domain audit fixtures, part 2 (see test-fixtures-unfamiliar.ts). Tests only. */
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';

/**
 * Document approval workflow. Audit: `approver uuid` + `Approval: approver` gave both `approver`
 * and `approver_id`; R4 `WorkflowState(workflow,name)` compiled to no unique.
 */
export const workflow: Sample = {
  name: 'workflow',
  blueprint: bp('Editors move documents through custom workflow states after approval.', [
    'Define workflow states',
    'Save document versions and get them approved',
  ]),
  spec: spec(
    [
      entity('Workflow', [f('name', 'string')]),
      entity('WorkflowState', [
        f('workflow', 'Workflow id'),
        f('name', 'string'),
        f('position', 'number'),
      ]),
      entity('Document', [
        f('title', 'string'),
        f('workflow', 'Workflow id'),
        f('state', 'string'),
      ]),
      entity('DocumentVersion', [
        f('document', 'Document id'),
        f('body', 'text'),
        f('number', 'number'),
      ]),
      entity('Approval', [
        f('version', 'DocumentVersion id'),
        f('approver', 'uuid'),
        f('decision', 'enum(approved|rejected)'),
      ]),
    ],
    ['Editor', 'Approver', 'Admin'],
    [
      rule('R1', 'Versions', 'Saved versions never change'),
      rule('R2', 'Approvals', 'One approval per approver per version'),
      rule('R3', 'Moves', 'A document moves on only after approval'),
      rule('R4', 'States', 'State names are unique within a workflow'),
    ],
  ),
  draft: {
    operations: [
      op(
        'defineState',
        'command',
        'authenticated',
        'WorkflowState',
        'Admin',
        'workflow, name, position',
        'none',
        'update',
      ),
      op(
        'saveVersion',
        'command',
        'authenticated',
        'DocumentVersion, Document',
        'Editor',
        'document, body',
        'none',
        'update',
      ),
      op(
        'approveVersion',
        'command',
        'authenticated',
        'Approval, DocumentVersion',
        'Approver',
        'version, decision',
        'none',
        'update',
      ),
      op(
        'moveDocument',
        'command',
        'authenticated',
        'Document',
        'Editor',
        'state',
        'none',
        'update',
      ),
      op('listDocuments', 'query', 'authenticated', 'Document', 'Editor', '', 'none', 'read'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'Versions are immutable',
        enforcement: 'rls',
        location: 'DocumentVersion',
      },
      {
        rule: 'R2',
        statement: 'One approval per approver',
        enforcement: 'constraint',
        location: 'Approval(version,approver)',
      },
      {
        rule: 'R3',
        statement: 'Move only after approval',
        enforcement: 'service',
        location: 'moveDocument',
      },
      {
        rule: 'R4',
        statement: 'Unique state names',
        enforcement: 'constraint',
        location: 'WorkflowState(workflow,name)',
      },
    ],
    stateMachines: [],
    queryPatterns: ['Document: filter state; sort updatedAt; by listDocuments'],
    ownership: ['Document: editor', 'DocumentVersion: via Document', 'Approval: approver'],
    checks: [],
    derived: [],
  },
};

/** Tree pledges. Audit: R1 `constraint @ Pledge(sapling)` compiled to no unique, yet passed. */
export const grove: Sample = {
  name: 'grove',
  blueprint: bp('Wardens plant saplings in groves; members pledge to look after one.', [
    'Browse saplings',
    'Pledge to care for a sapling',
  ]),
  spec: spec(
    [
      entity('Grove', [f('name', 'string')]),
      entity('Sapling', [f('grove', 'Grove id'), f('species', 'string'), f('plantedOn', 'date')]),
      entity('Pledge', [
        f('sapling', 'Sapling id'),
        f('status', 'enum(active|lapsed)'),
        f('since', 'date'),
      ]),
    ],
    ['Member', 'Warden'],
    [
      rule('R1', 'Pledges', 'A sapling has at most one active pledge'),
      rule('R2', 'Saplings', 'Species names are at most 80 characters'),
      rule('R3', 'Pledges', 'Pledges lapse after a year'),
    ],
  ),
  draft: {
    operations: [
      op(
        'pledgeSapling',
        'command',
        'authenticated',
        'Pledge, Sapling',
        'Member',
        'sapling',
        'lock:Sapling',
        'update',
      ),
      op('listSaplings', 'query', 'public', 'Sapling', 'Member', '', 'none', 'read'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'One active pledge per sapling',
        enforcement: 'constraint',
        location: 'Pledge(sapling)',
      },
      {
        rule: 'R2',
        statement: 'Species max 80',
        enforcement: 'constraint',
        location: 'Sapling(species)',
      },
      { rule: 'R3', statement: 'Lapse after a year', enforcement: 'job', location: '' },
    ],
    stateMachines: ['Pledge.status: active>lapsed by Warden via lapsePledges'],
    queryPatterns: ['Sapling: filter grove; sort plantedOn; by listSaplings'],
    ownership: ['Sapling: warden', 'Pledge: member'],
    checks: ['Sapling.species: max 80'],
    derived: [],
  },
};

/**
 * Equipment booking across sites. Audit: on Base44 only concurrency was blocked — the job rule R4
 * and the service gate R3 were not (stack selection, C4 scope).
 */
export const facility: Sample = {
  name: 'facility',
  blueprint: bp('Technicians reserve site equipment; inspections are recorded and reminded.', [
    'Reserve equipment for a time range',
    'Record inspections; email reminders for due inspections',
  ]),
  spec: spec(
    [
      entity('Site', [f('name', 'string')]),
      entity('Equipment', [f('name', 'string')]),
      entity('SiteAccess', [f('note', 'string')]),
      entity('Reservation', [
        f('equipment', 'Equipment id'),
        f('startsAt', 'date time'),
        f('endsAt', 'date time'),
        f('status', 'enum(booked|cancelled)'),
      ]),
      entity('Inspection', [f('result', 'enum(pass|fail)'), f('notes', 'text')]),
    ],
    ['Technician', 'SiteManager'],
    [
      rule('R1', 'Reservations', 'No overlapping reservations of the same equipment'),
      rule('R2', 'Access', 'Only site members see its equipment'),
      rule('R3', 'Inspections', 'Failed equipment cannot be reserved'),
      rule('R4', 'Reminders', 'Inspection reminders go out monthly'),
    ],
  ),
  draft: {
    operations: [
      op('listEquipment', 'query', 'authenticated', 'Equipment', 'Technician', '', 'none', 'read'),
      op(
        'reserveEquipment',
        'command',
        'authenticated',
        'Reservation, Equipment',
        'Technician',
        'equipment, startsAt, endsAt',
        'overlap:Reservation(equipment,startsAt,endsAt)',
        'create',
      ),
      op(
        'cancelReservation',
        'command',
        'authenticated',
        'Reservation',
        'Technician',
        '',
        'none',
        'transition',
      ),
      op(
        'grantAccess',
        'command',
        'authenticated',
        'SiteAccess',
        'SiteManager',
        'note',
        'none',
        'update',
      ),
      op(
        'recordInspection',
        'command',
        'authenticated',
        'Inspection',
        'Technician',
        'result, notes',
        'none',
        'update',
      ),
      op('sendInspectionReminders', 'command', 'internal', 'Inspection', '', '', 'none', 'update'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'No overlaps',
        enforcement: 'constraint',
        location: 'Reservation(equipment,startsAt,endsAt)',
      },
      {
        rule: 'R2',
        statement: 'Members see their site',
        enforcement: 'rls',
        location: 'Equipment',
      },
      {
        rule: 'R3',
        statement: 'Failed equipment is not reservable',
        enforcement: 'service',
        location: 'reserveEquipment',
      },
      {
        rule: 'R4',
        statement: 'Monthly reminders',
        enforcement: 'job',
        location: 'sendInspectionReminders',
      },
    ],
    stateMachines: ['Reservation.status: booked>cancelled by Technician via cancelReservation'],
    queryPatterns: ['Equipment: filter name; sort name; by listEquipment'],
    ownership: [
      'Equipment: tenant Site',
      'SiteAccess: tenant Site',
      'Reservation: technician',
      'Inspection: tenant Site',
    ],
    checks: [],
    derived: [],
  },
};
