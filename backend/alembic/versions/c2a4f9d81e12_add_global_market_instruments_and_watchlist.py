"""Add global market instruments and instrument watchlist items

Revision ID: c2a4f9d81e12
Revises: b7892e0b0f85
Create Date: 2026-12-09 22:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c2a4f9d81e12'
down_revision: Union[str, None] = 'b7892e0b0f85'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'market_instruments',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('symbol', sa.String(length=50), nullable=False),
        sa.Column('provider_symbol', sa.String(length=64), nullable=True),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('instrument_type', sa.String(length=30), nullable=False),
        sa.Column('exchange', sa.String(length=30), nullable=False),
        sa.Column('market', sa.String(length=30), nullable=False),
        sa.Column('country', sa.String(length=80), nullable=False),
        sa.Column('currency', sa.String(length=10), nullable=False),
        sa.Column('category', sa.String(length=60), nullable=True),
        sa.Column('region', sa.String(length=40), nullable=True),
        sa.Column('sector', sa.String(length=80), nullable=True),
        sa.Column('industry', sa.String(length=120), nullable=True),
        sa.Column('market_cap_tier', sa.String(length=30), nullable=True),
        sa.Column('is_ticker_featured', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('asset_id', sa.Integer(), nullable=True),
        sa.Column('last_value', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('absolute_change', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('percentage_change', sa.Numeric(precision=10, scale=4), nullable=True),
        sa.Column('open_price', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('high_price', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('low_price', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('previous_close', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('volume', sa.Numeric(precision=20, scale=2), nullable=True),
        sa.Column('market_cap', sa.Numeric(precision=22, scale=2), nullable=True),
        sa.Column('week_52_high', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('week_52_low', sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column('data_source', sa.String(length=60), nullable=True),
        sa.Column('data_type', sa.String(length=30), nullable=False, server_default='unavailable'),
        sa.Column('market_status', sa.String(length=30), nullable=False, server_default='unknown'),
        sa.Column('is_stale', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('last_updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['asset_id'], ['assets.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('symbol', 'exchange', name='uq_market_instrument_symbol_exchange'),
    )
    op.create_index(op.f('ix_market_instruments_id'), 'market_instruments', ['id'], unique=False)
    op.create_index(op.f('ix_market_instruments_symbol'), 'market_instruments', ['symbol'], unique=False)
    op.create_index(op.f('ix_market_instruments_instrument_type'), 'market_instruments', ['instrument_type'], unique=False)
    op.create_index(op.f('ix_market_instruments_exchange'), 'market_instruments', ['exchange'], unique=False)
    op.create_index(op.f('ix_market_instruments_market'), 'market_instruments', ['market'], unique=False)
    op.create_index(op.f('ix_market_instruments_category'), 'market_instruments', ['category'], unique=False)
    op.create_index(op.f('ix_market_instruments_sector'), 'market_instruments', ['sector'], unique=False)
    op.create_index(op.f('ix_market_instruments_market_cap_tier'), 'market_instruments', ['market_cap_tier'], unique=False)
    op.create_index(op.f('ix_market_instruments_asset_id'), 'market_instruments', ['asset_id'], unique=False)

    op.create_table(
        'instrument_watchlist_items',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('instrument_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['instrument_id'], ['market_instruments.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'instrument_id', name='uq_instrument_watchlist_user_inst'),
    )
    op.create_index(op.f('ix_instrument_watchlist_items_id'), 'instrument_watchlist_items', ['id'], unique=False)
    op.create_index(op.f('ix_instrument_watchlist_items_user_id'), 'instrument_watchlist_items', ['user_id'], unique=False)
    op.create_index(op.f('ix_instrument_watchlist_items_instrument_id'), 'instrument_watchlist_items', ['instrument_id'], unique=False)


def downgrade() -> None:
    op.drop_table('instrument_watchlist_items')
    op.drop_table('market_instruments')
