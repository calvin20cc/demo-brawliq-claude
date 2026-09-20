.PHONY: train

# Run the full training pipeline: build dataset → train → upload
# Usage: make train
# Override end date: make train DATASET_END=2024-12-31
# Skip storage upload (for local dev): make train NO_UPLOAD=--no-upload
DATASET_END   ?= $(shell date -I)
DATASET_RUN_ID = $(shell date +training_%Y%m%d_%H%M%S)
NO_UPLOAD     ?=

# NOTE: The Supabase 'model-artifacts' bucket must exist (private) before
# first run. Create it manually in the Supabase dashboard.
train:
	uv run python -m ml_service.training.build_dataset \
		--start 2010-01-01 \
		--end $(DATASET_END) \
		--run-id $(DATASET_RUN_ID)
	uv run python -m ml_service.training.train \
		--dataset $(DATASET_RUN_ID) \
		$(NO_UPLOAD)
