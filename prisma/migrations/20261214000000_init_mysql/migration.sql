-- CreateTable
CREATE TABLE `clients` (
    `id` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(120) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `industry` VARCHAR(191) NOT NULL,
    `logoUrl` VARCHAR(191) NULL,
    `primaryColor` VARCHAR(191) NOT NULL DEFAULT '#111111',
    `secondaryColor` VARCHAR(191) NOT NULL DEFAULT '#F5F5F5',
    `fontFamily` VARCHAR(191) NOT NULL DEFAULT 'Inter',
    `toneOfVoice` TEXT NOT NULL,
    `targetAudience` TEXT NOT NULL,
    `bannedWords` JSON NOT NULL,
    `products` JSON NOT NULL,
    `timezone` VARCHAR(191) NOT NULL DEFAULT 'Asia/Jakarta',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `clients_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `social_accounts` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `platform` ENUM('INSTAGRAM', 'TIKTOK', 'LINKEDIN') NOT NULL,
    `accountName` VARCHAR(120) NOT NULL,
    `platformAccountId` VARCHAR(191) NULL,
    `encryptedAccessToken` TEXT NOT NULL,
    `tokenExpiresAt` DATETIME(3) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `lastSyncedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `social_accounts_clientId_isActive_idx`(`clientId`, `isActive`),
    UNIQUE INDEX `social_accounts_clientId_platform_accountName_key`(`clientId`, `platform`, `accountName`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaigns` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `briefPrompt` TEXT NOT NULL,
    `format` ENUM('IG_CAROUSEL', 'SINGLE_POST', 'TIKTOK_REELS_SCRIPT') NOT NULL,
    `status` ENUM('QUEUED', 'RESEARCHING', 'GENERATING', 'QA_REVIEW', 'READY', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `scheduledAt` DATETIME(3) NULL,
    `publishedAt` DATETIME(3) NULL,
    `caption` TEXT NULL,
    `hashtags` JSON NULL,
    `researchData` JSON NULL,
    `agentLogs` JSON NULL,
    `qaScore` DOUBLE NULL,
    `qaRevisionCount` INTEGER NOT NULL DEFAULT 0,
    `externalPostId` VARCHAR(191) NULL,
    `failureReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `campaigns_clientId_status_createdAt_idx`(`clientId`, `status`, `createdAt`),
    INDEX `campaigns_status_scheduledAt_idx`(`status`, `scheduledAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_slides` (
    `id` VARCHAR(191) NOT NULL,
    `campaignId` VARCHAR(191) NOT NULL,
    `slideNumber` INTEGER NOT NULL,
    `headline` VARCHAR(191) NOT NULL,
    `bodyText` TEXT NOT NULL,
    `visualPrompt` TEXT NOT NULL,
    `rawBackgroundUrl` VARCHAR(191) NULL,
    `finalRenderedUrl` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `campaign_slides_campaignId_idx`(`campaignId`),
    UNIQUE INDEX `campaign_slides_campaignId_slideNumber_key`(`campaignId`, `slideNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `winning_patterns` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `patternSummary` TEXT NOT NULL,
    `metricHighlight` VARCHAR(191) NOT NULL,
    `sourceCampaignId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `winning_patterns_sourceCampaignId_key`(`sourceCampaignId`),
    INDEX `winning_patterns_clientId_createdAt_idx`(`clientId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `social_accounts` ADD CONSTRAINT `social_accounts_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_slides` ADD CONSTRAINT `campaign_slides_campaignId_fkey` FOREIGN KEY (`campaignId`) REFERENCES `campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `winning_patterns` ADD CONSTRAINT `winning_patterns_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `winning_patterns` ADD CONSTRAINT `winning_patterns_sourceCampaignId_fkey` FOREIGN KEY (`sourceCampaignId`) REFERENCES `campaigns`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

