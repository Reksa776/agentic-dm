-- CreateTable
CREATE TABLE `agency_sprints` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `createdByUserId` VARCHAR(191) NOT NULL,
    `ceoDirective` TEXT NOT NULL,
    `sprintScope` ENUM('SOCIAL_SPRINT', 'ECOMMERCE_SPRINT', 'FULL_AGENCY_SPRINT') NOT NULL,
    `status` ENUM('QUEUED', 'RUNNING', 'AWAITING_CEO_APPROVAL', 'APPROVED_EXECUTING', 'COMPLETED', 'REVISION_REQUESTED', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `activeRoom` VARCHAR(64) NULL,
    `departmentStates` JSON NOT NULL,
    `managerReport` JSON NULL,
    `ceoFeedback` TEXT NULL,
    `linkedCampaignId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `agency_sprints_linkedCampaignId_key`(`linkedCampaignId`),
    INDEX `agency_sprints_clientId_status_createdAt_idx`(`clientId`, `status`, `createdAt`),
    INDEX `agency_sprints_createdByUserId_idx`(`createdByUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `agency_sprints` ADD CONSTRAINT `agency_sprints_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `agency_sprints` ADD CONSTRAINT `agency_sprints_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `agency_sprints` ADD CONSTRAINT `agency_sprints_linkedCampaignId_fkey` FOREIGN KEY (`linkedCampaignId`) REFERENCES `campaigns`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

