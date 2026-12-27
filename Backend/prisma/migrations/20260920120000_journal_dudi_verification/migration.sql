ALTER TABLE `journals`
  ADD COLUMN `dudiVerifiedAt` DATETIME(3) NULL,
  ADD COLUMN `dudiVerifiedById` VARCHAR(191) NULL,
  ADD COLUMN `dudiVerificationNote` TEXT NULL;

ALTER TABLE `journals`
  ADD INDEX `journals_dudiVerifiedById_idx` (`dudiVerifiedById`);

ALTER TABLE `journals`
  ADD CONSTRAINT `journals_dudiVerifiedById_fkey`
    FOREIGN KEY (`dudiVerifiedById`) REFERENCES `users`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
