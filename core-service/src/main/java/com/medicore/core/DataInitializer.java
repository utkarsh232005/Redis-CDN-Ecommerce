package com.medicore.core;

import com.medicore.core.model.Product;
import com.medicore.core.repository.ProductRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.List;

@Configuration
public class DataInitializer {

    @Bean
    public CommandLineRunner initData(ProductRepository productRepository) {
        return args -> {
            if (productRepository.count() == 0) {
                List<Product> products = List.of(
                        new Product("1", "Summer Floral Dress", "CaRa", 5, 45.99, "/cdn/products/f1.jpg"),
                        new Product("2", "Vintage Graphic Tee", "CaRa", 4, 19.99, "/cdn/products/f2.jpg"),
                        new Product("3", "Denim Jacket", "CaRa", 5, 59.99, "/cdn/products/f3.jpg"),
                        new Product("4", "Comfortable Sneakers", "CaRa", 4, 39.99, "/cdn/products/f4.jpg"),
                        new Product("5", "Classic Aviator Sunglasses", "CaRa", 5, 15.99, "/cdn/products/f5.jpg"),
                        new Product("6", "Leather Wallet", "CaRa", 4, 25.99, "/cdn/products/f6.jpg"),
                        new Product("7", "Cotton Chinos", "CaRa", 5, 35.99, "/cdn/products/f7.jpg"),
                        new Product("8", "Casual Button Down", "CaRa", 4, 29.99, "/cdn/products/f8.jpg")
                );
                productRepository.saveAll(products);
            }
        };
    }
}
