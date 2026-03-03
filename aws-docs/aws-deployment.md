# Deploying with AWS (100% Free Tier)

Deploying to AWS using the exact `docker-compose.yml` is possible under the **AWS Free Tier**, but you must be careful because AWS guarantees are strictly time-bound (12 months free) and resource-bound.

Here is the strategy to deploy your project (Node.js, Nginx, Redis, MinIO) onto an **Amazon EC2 (Elastic Compute Cloud)** instance.

## Cost Breakdown: Free for 12 Months
AWS Free Tier gives you:
*   **750 hours/month** of a `t2.micro` or `t3.micro` EC2 instance (which is exactly enough to run 1 instance 24/7).
*   **30 GB** of Amazon Elastic Block Store (EBS) general-purpose storage per month.
*   **100 GB** of bandwidth out to the internet per month.

*⚠️ **WARNING**: The `t2.micro` instance only has **1GB of RAM**. Running Node, Redis, Nginx, and MinIO together will be a very tight fit and you might experience "Out of Memory" (OOM) crashes. To fix this, you MUST configure a "Swap File" (virtual RAM on the SSD) before starting Docker.*

---

## Step-by-Step Deployment Guide

### Step 1: Launch an EC2 Instance
1. Go to the [AWS Management Console](https://console.aws.amazon.com/) and log in.
2. Search for **EC2** and click "Instances" -> **"Launch instances"**.
3. **Name:** `cara-ecommerce`
4. **OS/AMI:** Select **Ubuntu Server 24.04 LTS** (Make sure the "Free tier eligible" badge is there).
5. **Instance Type:** Select **t2.micro** (or `t3.micro` depending on your region) (1 vCPU, 1 GiB Memory) - "Free tier eligible".
6. **Key Pair:** Click "Create new key pair", name it `cara-key`, and download the `.pem` file. **Keep this safe!**
7. **Network Settings:**
    *   Allow SSH traffic from Anywhere.
    *   Allow HTTP traffic from the internet (Port 80).
    *   Allow HTTPS traffic from the internet (Port 443).
8. **Storage:** Increase the default 8GB to **30 GB** (This is the max allowed on the Free Tier).
9. Click **Launch instance**.

### Step 2: Connect to your Server (SSH)
1. Open your terminal on your Mac.
2. Locate the `cara-key.pem` file you downloaded (likely in `~/Downloads`).
3. Set the correct permissions for the key:
   ```bash
   chmod 400 ~/Downloads/cara-key.pem
   ```
4. Find your EC2 instance's **Public IPv4 address** in the AWS console.
5. SSH into the server:
   ```bash
   ssh -i "~/Downloads/cara-key.pem" ubuntu@<YOUR_EC2_PUBLIC_IP>
   ```

### Step 3: Create a Swap File (Crucial for 1GB RAM)
Since 1GB RAM is not enough for all your Docker containers, we need to create a 2GB Virtual Memory Swap File. Run these commands on the server:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
# Make it permanent after reboot
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### Step 4: Install Docker and Git
Run these commands to install Docker and clone your code:

```bash
# Update Ubuntu
sudo apt update && sudo apt upgrade -y

# Install Docker
sudo apt-get install -y docker.io docker-compose-v2 git

# Start and enable Docker
sudo systemctl enable --now docker

# Give the Ubuntu user permission to run Docker commands
sudo usermod -aG docker $USER
```
*(You will need to quickly disconnect (`exit`) and SSH back into the server for the Docker permissions to apply).*

### Step 5: Start the Application
1. SSH back into the server: `ssh -i "~/Downloads/cara-key.pem" ubuntu@<YOUR_EC2_PUBLIC_IP>`
2. Clone your repository (you will need to push your local code to GitHub first!):
   ```bash
   git clone <YOUR_GITHUB_REPO_URL>
   cd <YOUR_REPO_NAME>
   ```
3. Copy your `.env` example to a real `.env` file inside the backend folder:
   ```bash
   cp backend/.env.example backend/.env
   ```
4. **IMPORTANT: Edit the Nginx Configuration**
   Right now, your frontend `script.js` tries to guess the API URL. On AWS, you need to tell Nginx to serve the site. Open `nginx.conf`:
   ```bash
   nano nginx/nginx.conf
   ```
   If needed, replace `localhost` settings with your EC2 Public IP or a Domain Name if you have one.
   *(Press `Ctrl+X`, then `Y`, then `Enter` to save and exit Nano).*

5. **Start Docker Compose:**
   ```bash
   docker compose up -d --build
   ```

### Step 6: Test the Deployment
Navigate to `http://<YOUR_EC2_PUBLIC_IP>` in your web browser. You should see the CaRa storefront!

### Important Notes on AWS Cost Management:
1. **Set up a Billing Alarm:** In the AWS Billing Console, create a Budget Alarm to notify you if costs exceed $1.00.
2. **Elastic IP:** If you stop and start an EC2 instance, its IP address changes. If you need a permanent IP, allocate an "Elastic IP" and attach it to the instance (1 Elastic IP attached to a running instance is free).
3. **12 Month Limit:** Remember this is only free for the first 12 months after creating your AWS account!
