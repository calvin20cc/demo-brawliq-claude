.PHONY: train calibrate train-and-publish

# Run the full training pipeline: build dataset → train → upload
# Usage: make train
# Override end date:         make train DATASET_END=2024-12-31
# Skip storage upload:       make train NO_UPLOAD=--no-upload
# Windows/OneDrive:          UV_LINK_MODE=copy make train
DATASET_END ?= $(shell date -I)
NO_UPLOAD   ?=

# NOTE: The Supabase 'model-artifacts' bucket must exist (private) before
# first run. Create it manually in the Supabase dashboard.
train:
	$(eval __RUN_ID := $(shell date +training_%Y%m%d_%H%M%S))
	uv run python -m ml_service.training.build_dataset \
		--start 2010-01-01 \
		--end $(DATASET_END) \
		--run-id $(__RUN_ID)
	uv run python -m ml_service.training.train \
		--dataset $(__RUN_ID) \
		$(NO_UPLOAD)

# Run calibration for an existing training run.
# Usage: make calibrate DATASET_RUN_ID=train_20240101_120000
calibrate:
	@test -n "$(DATASET_RUN_ID)" || \
		(echo "Usage: make calibrate DATASET_RUN_ID=<run-id>"; exit 1)
	uv run python -m ml_service.training.calibrate \
		--model $(DATASET_RUN_ID) \
		$(NO_UPLOAD)

# Full pipeline: build dataset → train → calibrate → artifact uploaded by calibrate.
# Usage: make train-and-publish
# Override end date:   make train-and-publish DATASET_END=2024-12-31
# Skip all uploads:    make train-and-publish NO_UPLOAD=--no-upload
train-and-publish:
	$(eval __RUN_ID := $(shell date +training_%Y%m%d_%H%M%S))
	uv run python -m ml_service.training.build_dataset \
		--start 2010-01-01 \
		--end $(DATASET_END) \
		--run-id $(__RUN_ID)
	uv run python -m ml_service.training.train \
		--dataset $(__RUN_ID) \
		--run-id $(__RUN_ID) \
		$(NO_UPLOAD)
	uv run python -m ml_service.training.calibrate \
		--model $(__RUN_ID) \
		$(NO_UPLOAD)
